/** Rolls a rollable: the one executor for tables, bundles, rows and slots. */
import {type Die, possibleTotals, type RolledDice, rollDice} from './dice.ts'
import type {
  Command,
  GenerateOptions,
  Range,
  Rollable,
  Row,
  Slot,
  StoreCommand,
  Table,
  Target,
  TextCommand,
  TextPart,
  Value,
} from './model.ts'
import {printText} from './notation.ts'
import {
  type Address,
  type GenerateStep,
  type Part,
  type Result,
  rowStep,
  type Run,
  shownText,
  type Step,
  type StoreStep,
  type TextStep,
  type Values,
} from './result.ts'
import {
  followLink,
  inputsOf,
  rangesOf,
  rowText,
  type Scope,
  type Tables,
} from './tables.ts'

export const ROOT: Address = '#1'
const DEPTH_LIMIT = 50
/** Far more than any table needs; a runaway one stops here. */
const RUN_LIMIT = 20_000
/** How often to try for a roll that isn't ignored before giving up. */
const TRY_LIMIT = 10_000

/** Something wrong with the tables, reported where it happened. */
class RollError extends Error {}

const failure = (error: unknown): string => {
  if (error instanceof RollError) return error.message
  throw error
}

type Context = Map<string, number>

const toValues = (context: Context): Values => Object.fromEntries(context)

/** What the commands of one run share. */
type Frame = {
  run: Run
  scope: Scope
  context: Context
  /** What the run itself wrote, `$roll` aside. */
  wrote: Context
  slots: Map<string, {slot: Slot; texts?: string[]}>
  depth: number
  /** How many steps of each name there have been, for numbering them. */
  names: Map<string, number>
}

/** How a generate asks for its target to be rolled. */
type Order = {
  options: Pick<GenerateOptions, 'dice' | 'title'>
  total?: number
  modifier?: number
  refuses?: (total: number) => boolean
  /** Rows the same generate already hit, when they must be unique. */
  taken?: Set<Row>
}

export type RollOptions = {dice?: Die}

const randomDie: Die = (sides) => Math.floor(Math.random() * sides) + 1

export const roll = (
  tables: Tables,
  path: string,
  rollable: Rollable,
  inputs: Values,
  options: RollOptions,
): Result => {
  const roller = new Roller(tables, options.dice ?? randomDie)
  const {run} = roller.run({
    address: ROOT,
    number: 1,
    path,
    rollable,
    context: new Map(Object.entries(inputs)),
    order: {options: {}},
    depth: 1,
  })
  return {root: run, errors: roller.errors}
}

class Roller {
  readonly errors: Address[] = []
  private runs = 0
  private readonly tables: Tables
  private readonly die: Die

  constructor(tables: Tables, die: Die) {
    this.tables = tables
    this.die = die
  }

  private dice(formula: string): RolledDice {
    return rollDice(formula, this.die)
  }

  /** Does something that may fail, noting the error on the step or run. */
  private attempt(node: {address: Address; error?: string}, act: () => void) {
    try {
      act()
    } catch (error) {
      node.error = failure(error)
      this.errors.push(node.address)
    }
  }

  run(request: {
    address: Address
    number: number
    path?: string
    rollable: Rollable
    context: Context
    order: Order
    depth: number
  }): {run: Run; wrote: Context; row?: Row} {
    const {address, number, path, rollable, order, depth} = request
    this.runs++
    const run: Run = {
      address,
      number,
      target: {path, title: order.options.title ?? rollable.title},
      state: 'rolled',
      pinned: false,
      inputs: {},
      exports: {},
      fallbacks: [],
      steps: [],
    }
    const frame: Frame = {
      run,
      scope: this.tables.scopeOf(rollable),
      context: new Map(request.context),
      wrote: new Map(),
      slots: new Map(
        rollable.kind === 'table'
          ? rollable.slots?.map((slot) => [slot.name, {slot}])
          : [],
      ),
      depth,
      names: new Map(),
    }
    let row: Row | undefined
    this.attempt(run, () => {
      this.fillInputs(rollable, frame)
      if (rollable.kind === 'table') {
        row = this.chooseRow(rollable, order, frame)
        order.taken?.add(row)
        if (rollable.stores !== undefined)
          this.command(
            {
              type: 'store',
              op: 'set',
              values: [
                {
                  name: rollable.stores,
                  value: {kind: 'name', name: rowText(row.body)},
                },
              ],
            },
            'do',
            frame,
            run.steps,
          )
      }
      this.body(rollable.body ?? [], 'do', frame)
      if (row && run.row) this.body(row.body, printRange(run.row), frame)
    })
    run.exports = toValues(frame.wrote)
    if (run.total !== undefined) frame.wrote.set('$roll', run.total)
    return {run, wrote: frame.wrote, row}
  }

  /** Runs fallbacks for the inputs that nothing has filled. */
  private fillInputs(rollable: Rollable, frame: Frame): void {
    const {context, run} = frame
    const inputs = inputsOf(rollable)
    for (const command of rollable.fallbacks ?? []) {
      const fills =
        command.type === 'store' ? command.values : (command.export ?? [])
      const missing = fills.filter(({name}) => !context.has(name))
      if (missing.length === 0) continue
      // What a fallback writes fills an input, so the run didn't write it.
      const filling: Frame = {
        ...frame,
        context: new Map(context),
        wrote: new Map(),
      }
      this.command(
        command.type === 'store'
          ? {
              ...command,
              values: command.values.filter(({name}) => !context.has(name)),
            }
          : command,
        'fallback',
        filling,
        run.fallbacks,
      )
      for (const {name} of missing) {
        const value = filling.wrote.get(name)
        if (value !== undefined) context.set(name, value)
      }
    }
    run.inputs = Object.fromEntries(
      inputs.flatMap((name) => {
        const value = context.get(name)
        return value === undefined ? [] : [[name, value]]
      }),
    )
    const unfilled = inputs.filter((name) => !context.has(name))
    if (unfilled.length)
      throw new RollError(
        `This needs ${unfilled.join(' and ')}, which nothing has set.`,
      )
  }

  private chooseRow(table: Table, order: Order, frame: Frame): Row {
    const {run, scope, context} = frame
    let column = 0
    if (scope.columns) {
      const {input, names} = scope.columns
      column = nearest(context.get(input)!, names.length)
      run.column = column
      column--
    }
    const rows = table.rows.flatMap((row, index) => {
      const range = rangesOf(row, index)[column]
      return range ? [{row, range}] : []
    })
    const modifier = order.modifier ?? 0
    if (modifier !== 0) run.modifier = modifier

    if (order.total !== undefined) {
      run.total = order.total + modifier
    } else {
      const formula =
        order.options.dice ??
        table.dice ??
        (table.rows[0].ranges ? undefined : `d${table.rows.length}`)
      if (formula === undefined)
        throw new RollError(
          'This table has no dice, so it can only be used with total.',
        )
      const refused = (total: number): boolean => {
        const sum = total + modifier
        if (order.refuses?.(sum)) return true
        const hit = order.taken?.size && rowFor(rows, sum)
        return hit ? order.taken!.has(hit.row) : false
      }
      const mayRefuse = Boolean(order.refuses) || Boolean(order.taken?.size)
      const nothingLeft = () =>
        new RollError(
          'There is nothing left to roll: every total is ruled out.',
        )
      if (mayRefuse && [...possibleTotals(formula)].every(refused))
        throw nothingLeft()
      let dice = this.dice(formula)
      for (let tries = 1; mayRefuse && refused(dice.total); tries++) {
        if (tries >= TRY_LIMIT) throw nothingLeft()
        dice = this.dice(formula)
      }
      run.dice = dice
      run.total = dice.total + modifier
    }

    const hit = rowFor(rows, run.total)
    if (!hit)
      throw new RollError(
        rows.length === 0
          ? `No row has a range in the column ${scope.columns?.names[column]}.`
          : `No row covers ${run.total}.`,
      )
    run.row = hit.range
    return hit.row
  }

  private body(commands: Command[], section: string, frame: Frame): void {
    for (const command of commands)
      this.command(command, section, frame, frame.run.steps)
  }

  private command(
    command: Command,
    section: string,
    frame: Frame,
    steps: Step[],
  ): void {
    /** The step's address, numbered if the body has had one alike. */
    const base = (name: string) => {
      const key = `${section}:${name}`
      const count = (frame.names.get(key) ?? 0) + 1
      frame.names.set(key, count)
      return {
        address: `${frame.run.address} > ${key}${count > 1 ? ` ${count}` : ''}`,
        ofRow: section !== 'do' && section !== 'fallback',
      }
    }
    if (command.type === 'text') {
      const step: TextStep = {
        ...base('text'),
        kind: 'text',
        parts: [],
        plain: '',
        pinned: false,
      }
      steps.push(step)
      this.text(command, step, frame)
    } else if (command.type === 'generate') {
      const {target, title} = this.targetOf(command.target, frame.scope)
      const step: GenerateStep = {
        ...base(target.path ?? 'inline'),
        kind: 'generate',
        target: {...target, title: command.title ?? title},
        unopened: command.deferred === true,
        runs: [],
      }
      steps.push(step)
      if (!step.unopened)
        this.attempt(step, () => this.generate(command, step, frame))
    } else {
      for (const {name, value} of command.values) {
        const verb = {set: 'store', add: 'add', subtract: 'subtract'}[
          command.op
        ]
        const step: StoreStep = {
          ...base(`${verb} ${name}`),
          kind: 'store',
          name,
        }
        steps.push(step)
        this.attempt(step, () =>
          this.store(command.op, name, value, step, frame),
        )
      }
    }
  }

  private targetOf(
    target: Target,
    scope: Scope,
  ): {target: {path?: string}; title?: string; rollable?: Rollable} {
    if ('inline' in target)
      return {target: {}, title: target.inline.title, rollable: target.inline}
    const path = followLink(scope.path, target.path)
    const rollable = this.tables.rollables.get(path)
    return {target: {path}, title: rollable?.title, rollable}
  }

  private read(name: string, frame: Frame): number {
    const value = name === '$roll' ? frame.run.total : frame.context.get(name)
    if (value === undefined)
      throw new RollError(`There is no value called ${name} here.`)
    return value
  }

  /** The number a value stands for: a scale's name wins over a stored value. */
  private value(
    value: Value,
    frame: Frame,
    scale?: string[],
  ): {value: number; dice?: RolledDice} {
    if (value.kind === 'number') return {value: value.value}
    if (value.kind === 'dice') {
      const dice = this.dice(value.formula)
      return {value: dice.total, dice}
    }
    const position = scale?.indexOf(value.name) ?? -1
    return {
      value: position === -1 ? this.read(value.name, frame) : position + 1,
    }
  }

  private store(
    op: StoreCommand['op'],
    name: string,
    written: Value,
    step: StoreStep,
    frame: Frame,
  ): void {
    const {value, dice} = this.value(
      written,
      frame,
      frame.scope.scales.get(name),
    )
    if (dice) step.dice = dice
    step.value =
      op === 'set'
        ? value
        : this.read(name, frame) + (op === 'add' ? value : -value)
    frame.context.set(name, step.value)
    frame.wrote.set(name, step.value)
  }

  private generate(
    link: {target: Target} & GenerateOptions,
    step: {address: Address; runs: Run[]},
    frame: Frame,
  ): void {
    const {target, rollable} = this.targetOf(link.target, frame.scope)
    if (!rollable)
      throw new RollError(`${target.path} has problems, so it can't be rolled.`)
    if (frame.depth >= DEPTH_LIMIT)
      throw new RollError(
        `This is ${DEPTH_LIMIT} rolls deep, so it goes no further.`,
      )

    const number = (value: Value | undefined): number | undefined =>
      value && this.value(value, frame).value
    const count = number(link.rollCount) ?? 1
    if (count < 0) throw new RollError(`It can't be rolled ${count} times.`)
    const order: Order = {
      options: {dice: link.dice, title: link.title},
      total: number(link.total),
      modifier: number(link.modifier),
      refuses: this.refusals(link, frame),
      taken: link.unique && new Set(),
    }

    const context = new Map(frame.context)
    const {scales} = this.tables.scopeOf(rollable)
    for (const {name, value} of link.with ?? [])
      context.set(name, this.value(value, frame, scales.get(name)).value)

    for (let run = 1; run <= count; run++) {
      if (this.runs >= RUN_LIMIT)
        throw new RollError(
          `This has rolled ${RUN_LIMIT} times, so it goes no further.`,
        )
      const done = this.run({
        address: `${step.address}#${run}`,
        number: run,
        path: target.path,
        rollable,
        context,
        order,
        depth: frame.depth + 1,
      })
      step.runs.push(done.run)
      for (const {name, from} of link.export ?? []) {
        const value = done.wrote.get(from)
        if (value === undefined) continue
        frame.context.set(name, value)
        frame.wrote.set(name, value)
      }
    }
  }

  private refusals({ignore}: GenerateOptions, frame: Frame): Order['refuses'] {
    if (!ignore?.length) return undefined
    const ranges = ignore.map((item): Range => {
      if (item.kind === 'range') return item
      const value =
        item.kind === 'number' ? item.value : this.read(item.name, frame)
      return {from: value, to: value}
    })
    return (total) => ranges.some(({from, to}) => total >= from && total <= to)
  }

  private text(command: TextCommand, step: TextStep, frame: Frame): void {
    let percentLeft: number | undefined
    const errors: string[] = []
    for (const part of command.parts) {
      try {
        if (part.kind === 'percent' && percentLeft === undefined)
          step.percent = percentLeft = this.dice('d100').total
        const chosen =
          part.kind === 'percent' &&
          percentLeft! > 0 &&
          percentLeft! <= part.chance
        if (part.kind === 'percent') percentLeft! -= part.chance
        step.parts.push(this.part(part, chosen, step, frame))
      } catch (error) {
        errors.push(failure(error))
        step.parts.push({kind: 'prose', text: printText([part])})
      }
    }
    step.plain = step.parts.map(printPart).join('')
    if (errors.length) {
      step.error = errors.join(' ')
      this.errors.push(step.address)
    }
  }

  private part(
    part: TextPart,
    chosen: boolean,
    step: TextStep,
    frame: Frame,
  ): Part {
    switch (part.kind) {
      case 'literal':
        return {kind: 'prose', text: part.text}
      case 'dice':
        return {kind: 'dice', ...this.dice(part.formula)}
      case 'value': {
        const value = this.read(part.name, frame)
        const scale = frame.scope.scales.get(part.name)
        return {
          kind: 'value',
          name: part.name,
          value,
          ...(scale && {scaleName: scale[nearest(value, scale.length) - 1]}),
        }
      }
      case 'percent':
        return {kind: 'percent', text: part.text, chance: part.chance, chosen}
      case 'slot': {
        const {texts, runs} = this.fillSlot(part.name, step, frame)
        const text = texts[(part.index ?? 1) - 1]
        if (text === undefined)
          throw new RollError(
            `The slot ${part.name} has no result ${part.index ?? 1}.`,
          )
        return {
          kind: 'slot',
          name: part.name,
          text:
            part.letterCase === 'lower'
              ? text.toLowerCase()
              : part.letterCase === 'upper'
                ? text.toUpperCase()
                : text,
          runs,
        }
      }
    }
  }

  /** Rolls a slot the first time a run's text mentions it. */
  private fillSlot(
    name: string,
    step: TextStep,
    frame: Frame,
  ): {texts: string[]; runs: Run[]} {
    const filled = frame.slots.get(name)!
    if (filled.texts) return {texts: filled.texts, runs: []}
    const runs: Run[] = []
    this.generate(
      filled.slot,
      {address: `${step.address} > [${name}]`, runs},
      frame,
    )
    filled.texts = runs.map((run) => {
      const text = rowStep(run)
      return text ? shownText(text) : ''
    })
    return {texts: filled.texts, runs}
  }
}

/** A position in a list, or the nearest one to it. */
const nearest = (position: number, length: number): number =>
  Math.min(Math.max(position, 1), length)

/** The row a total picks: past either end is the first or last row. */
const rowFor = <T extends {range: Range}>(
  rows: T[],
  total: number,
): T | undefined => {
  if (rows.length === 0) return undefined
  const lowest = rows.reduce((a, b) => (b.range.from < a.range.from ? b : a))
  const highest = rows.reduce((a, b) => (b.range.to > a.range.to ? b : a))
  if (total < lowest.range.from) return lowest
  if (total > highest.range.to) return highest
  return rows.find(({range}) => total >= range.from && total <= range.to)
}

export const printRange = ({from, to}: Range): string =>
  from === to ? String(from) : `${from}-${to}`

const printPart = (part: Part): string => {
  switch (part.kind) {
    case 'prose':
    case 'slot':
      return part.text
    case 'dice':
      return String(part.total)
    case 'value':
      return part.scaleName ?? String(part.value)
    case 'percent':
      return part.chosen
        ? `*${part.text} (${part.chance}%)*`
        : `${part.text} (${part.chance}%)`
  }
}
