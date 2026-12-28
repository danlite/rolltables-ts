/** Rolls a rollable: the one executor for tables, bundles, rows and slots. */
import {
  type Die,
  facesOf,
  possibleTotals,
  rollAgain,
  type RolledDice,
  rollDice,
} from './dice.ts'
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
import {printRange, printText} from './notation.ts'
import type {Recorded, RecordedItem, Recording} from './recording.ts'
import {
  type Address,
  type GenerateStep,
  type Part,
  printPart,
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
  namesSet,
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

type Known = {
  value: number
  /** The run or step whose dice decided it, unless nothing here did. */
  from?: Address
}

type Context = Map<string, Known>

const toValues = (context: Context): Values =>
  Object.fromEntries([...context].map(([name, {value}]) => [name, value]))

/** What the commands of one run share. */
type Frame = {
  run: Run
  scope: Scope
  context: Context
  /** What the run itself wrote, `$roll` aside. */
  wrote: Context
  slots: Map<string, {slot: Slot; texts?: string[]}>
  depth: number
  /** Whether it or something above it is pinned, which holds its rows. */
  held: boolean
  /** How many steps of each name there have been, for numbering them. */
  names: Map<string, number>
}

/** How a generate asks for its target to be rolled. */
type Order = {
  options: Pick<GenerateOptions, 'dice' | 'title'>
  total?: Known
  modifier?: number
  refuses?: (total: number) => boolean
  /** Rows the same generate already hit, when they must be unique. */
  taken?: {
    all: Set<Row>
    /** Without those a person picked, who may pick the same row twice. */
    rolled: Set<Row>
  }
}

export type RollOptions = {
  dice?: Die
  /** Stops at a table with a choice hint, to ask which row to take. */
  stopAtChoices?: boolean
}

/** Which row should a run take? Answered with a `pick` or a `reroll`. */
export type Question = {
  /** The run that is waiting. */
  at: Address
  prompt?: string
  rows: {range: Range; text: string}[]
}

/** What an edit needs to know about somewhere in a result. */
export type Place =
  | {
      kind: 'run'
      run: Run
      rollable: Rollable
      /** The generate it belongs to, if its runs can be removed. */
      owner?: Address
    }
  | {kind: 'text' | 'store'}
  | {
      kind: 'generate'
      step: GenerateStep
      /** What its roll count came to, if it sets one. */
      count?: number
    }
export type Places = Map<Address, Place>

export type Rolled = {
  result: Result
  recording: Recording
  question?: Question
  /** Where dice were rolled now, rather than taken from the recording. */
  fresh: Address[]
  /** What the recording holds that this roll had no use for. */
  unused: Address[]
  places: Places
}

export const randomDie: Die = (sides) => Math.floor(Math.random() * sides) + 1

export const roll = (
  tables: Tables,
  path: string,
  rollable: Rollable,
  inputs: Values,
  recording: Recording,
  options: RollOptions & {
    /** Where not to stop, since a person has asked for a roll. */
    rollAt?: Address
  },
): Rolled => {
  const roller = new Roller(tables, recording, options)
  const {run} = roller.run({
    address: ROOT,
    number: 1,
    path,
    rollable,
    context: new Map(
      Object.entries(inputs).map(([name, value]) => [name, {value}]),
    ),
    order: {options: {}},
    depth: 1,
    held: false,
  })
  const {errors, question, fresh, places} = roller
  const {kept, unused, lost} = roller.recorded()
  return {
    // Until the roll is finished, there is no telling what has no place in it.
    result: {
      root: run,
      errors,
      orphans: question
        ? []
        : [
            ...lost,
            ...Object.entries(unused).map(([address, recorded]) => ({
              address,
              recorded,
            })),
          ],
    },
    recording: {...unused, ...kept},
    question,
    fresh,
    unused: Object.keys(unused),
    places,
  }
}

class Roller {
  readonly errors: Address[] = []
  private runs = 0
  private readonly tables: Tables
  private readonly die: Die
  private readonly before: Recording
  private readonly options: RollOptions & {rollAt?: Address}
  private readonly after: Recording = {}
  private readonly used = new Set<Address>()
  /** Choices whose place is still there, but which it no longer allows. */
  private readonly lost: RecordedItem[] = []
  readonly fresh: Address[] = []
  readonly places: Places = new Map()
  /** Once there is one, nothing more is rolled. */
  question?: Question

  constructor(
    tables: Tables,
    recording: Recording,
    options: RollOptions & {rollAt?: Address},
  ) {
    this.tables = tables
    this.before = recording
    this.options = options
    this.die = options.dice ?? randomDie
  }

  recorded(): {kept: Recording; unused: Recording; lost: RecordedItem[]} {
    const unused = Object.entries(this.before).filter(
      ([address]) => !this.used.has(address),
    )
    return {
      kept: this.after,
      unused: Object.fromEntries(unused),
      lost: this.lost,
    }
  }

  private recall(address: Address): Recorded | undefined {
    this.used.add(address)
    return this.before[address]
  }

  private record(address: Address, recorded: Recorded): void {
    this.after[address] = {...this.after[address], ...recorded}
  }

  private dice(formula: string, address: Address): RolledDice {
    const faces = this.recall(address)?.dice
    const again = faces && rollAgain(formula, faces)
    if (!again) this.fresh.push(address)
    const dice = again ?? rollDice(formula, this.die)
    this.record(address, {dice: facesOf(dice)})
    return dice
  }

  /** Does something that may fail, noting the error on the step or run. */
  private attempt(place: {address: Address; error?: string}, act: () => void) {
    try {
      act()
    } catch (error) {
      place.error = failure(error)
      this.errors.push(place.address)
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
    held: boolean
    owner?: Address
  }): {run: Run; wrote: Context} {
    const {address, number, path, rollable, order, depth, owner} = request
    this.runs++
    const recorded = this.recall(address)
    const pinned = recorded?.pinned === true
    if (pinned) this.record(address, {pinned})
    const run: Run = {
      address,
      number,
      target: {path, title: order.options.title ?? rollable.title},
      state: 'rolled',
      pinned,
      inputs: {},
      exports: {},
      fallbacks: [],
      steps: [],
    }
    this.places.set(address, {kind: 'run', run, rollable, owner})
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
      held: request.held || pinned,
      names: new Map(),
    }
    this.attempt(run, () => {
      this.fillInputs(rollable, frame)
      if (this.question) return
      let row: Row | undefined
      if (rollable.kind === 'table') {
        row = this.chooseRow(rollable, order, frame, recorded)
        if (!row) return
        order.taken?.all.add(row)
        if (run.state === 'rolled') order.taken?.rolled.add(row)
        if (rollable.stores !== undefined) {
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
          const stored = frame.context.get(rollable.stores)
          if (stored) stored.from = address
        }
      }
      this.body(rollable.body ?? [], 'do', frame)
      if (row && run.row) this.body(row.body, printRange(run.row), frame)
    })
    run.exports = toValues(frame.wrote)
    if (run.total !== undefined) frame.wrote.set('$roll', totalOf(run))
    return {run, wrote: frame.wrote}
  }

  /** Runs fallbacks for the inputs that nothing has filled. */
  private fillInputs(rollable: Rollable, frame: Frame): void {
    const {context, run} = frame
    const inputs = inputsOf(rollable)
    for (const command of rollable.fallbacks ?? []) {
      const missing = namesSet(command).filter((name) => !context.has(name))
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
      for (const name of missing) {
        const value = filling.wrote.get(name)
        if (value !== undefined) context.set(name, value)
      }
    }
    if (this.question) return
    run.inputs = Object.fromEntries(
      inputs.flatMap((name) => {
        const known = context.get(name)
        return known ? [[name, known.value]] : []
      }),
    )
    const unfilled = inputs.filter((name) => !context.has(name))
    if (unfilled.length)
      throw new RollError(
        `This needs ${unfilled.join(' and ')}, which nothing has set.`,
      )
  }

  /** Gives nothing if it has a question for a person instead. */
  private chooseRow(
    table: Table,
    order: Order,
    frame: Frame,
    recorded: Recorded = {},
  ): Row | undefined {
    const {run, scope, context} = frame
    const {address} = run
    const {columns} = scope
    const rowsIn = (position: number | undefined) => {
      if (columns)
        run.column = nearest(
          position ?? context.get(columns.input)!.value,
          columns.names.length,
        )
      return table.rows.flatMap((row, index) => {
        const range = rangesOf(row, index)[(run.column ?? 1) - 1]
        return range ? [{row, range}] : []
      })
    }
    const hold = (range: Range, total: number): void =>
      this.record(address, {
        row: range,
        total,
        ...(run.column !== undefined && {column: run.column}),
      })
    const modifier = order.modifier ?? 0
    if (modifier !== 0) run.modifier = modifier
    const formula =
      order.options.dice ??
      table.dice ??
      (table.rows[0].ranges ? undefined : `d${table.rows.length}`)
    const fallen = formula && recorded.dice && rollAgain(formula, recorded.dice)

    const {row: chosen, total: held, picked} = recorded
    if (chosen && held !== undefined && (frame.held || picked)) {
      const rows = rowsIn(recorded.column)
      const hit =
        rows.find(
          ({range}) => range.from === chosen.from && range.to === chosen.to,
        ) ?? rows.find(({range}) => held >= range.from && held <= range.to)
      if (hit) {
        if (picked) {
          run.state = 'picked'
          this.record(address, {picked})
        }
        if (fallen) {
          // They still count once it is unpinned.
          this.record(address, {dice: recorded.dice})
          if (fallen.total + modifier === held) run.dice = fallen
        }
        if (!picked && order.total && order.total.value + modifier === held)
          run.decidedBy = order.total.from
        run.total = held
        run.row = hit.range
        hold(hit.range, held)
        return hit.row
      }
      if (picked) this.lost.push({address, recorded})
    }

    const rows = rowsIn(undefined)
    if (order.total !== undefined) {
      run.total = order.total.value + modifier
      run.decidedBy = order.total.from
    } else {
      const refused = (total: number, taken?: Set<Row>): boolean => {
        const sum = total + modifier
        if (order.refuses?.(sum)) return true
        const hit = taken?.size && rowFor(rows, sum)
        return hit ? taken.has(hit.row) : false
      }
      if (fallen && !refused(fallen.total, order.taken?.rolled)) {
        run.dice = fallen
      } else if (
        this.options.stopAtChoices &&
        table.choose !== undefined &&
        this.options.rollAt !== address &&
        this.ask(table.choose, rows, order, address)
      ) {
        return undefined
      } else {
        if (formula === undefined)
          throw new RollError(
            'This table has no dice, so it can only be used with total.',
          )
        run.dice = this.allowed(
          formula,
          (total) => refused(total, order.taken?.all),
          Boolean(order.refuses ?? order.taken?.all.size),
        )
        this.fresh.push(address)
      }
      this.record(address, {dice: facesOf(run.dice)})
      run.total = run.dice.total + modifier
    }

    const hit = rowFor(rows, run.total)
    if (!hit)
      throw new RollError(
        rows.length === 0
          ? `No row has a range in the column ${columns?.names[run.column! - 1]}.`
          : `No row covers ${run.total}.`,
      )
    run.row = hit.range
    if (frame.held) hold(hit.range, run.total)
    return hit.row
  }

  /** Asks which row to take, unless there is none left to offer. */
  private ask(
    prompt: string,
    rows: {row: Row; range: Range}[],
    {refuses, taken}: Order,
    at: Address,
  ): boolean {
    const allowed = ({row, range: {from, to}}: (typeof rows)[number]) => {
      if (taken?.all.has(row)) return false
      if (!refuses) return true
      for (let total = from; total <= to; total++)
        if (!refuses(total)) return true
      return false
    }
    const offered = rows.filter(allowed)
    if (offered.length === 0) return false
    this.question = {
      at,
      prompt,
      rows: offered.map(({row, range}) => ({range, text: rowText(row.body)})),
    }
    return true
  }

  /** Rolls until the total isn't refused. */
  private allowed(
    formula: string,
    refused: (total: number) => boolean,
    mayRefuse: boolean,
  ): RolledDice {
    const nothingLeft = () =>
      new RollError('There is nothing left to roll: every total is ruled out.')
    if (mayRefuse && [...possibleTotals(formula)].every(refused))
      throw nothingLeft()
    let dice = rollDice(formula, this.die)
    for (let tries = 1; mayRefuse && refused(dice.total); tries++) {
      if (tries >= TRY_LIMIT) throw nothingLeft()
      dice = rollDice(formula, this.die)
    }
    return dice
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
    if (this.question) return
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
      this.places.set(step.address, {kind: 'text'})
      this.text(command, step, frame)
    } else if (command.type === 'generate') {
      const {target, title} = this.targetOf(command.target, frame.scope)
      const step: GenerateStep = {
        ...base(target.path ?? 'inline'),
        kind: 'generate',
        target: {...target, title: command.title ?? title},
        unopened: false,
        ...(command.rollCount && {counted: true}),
        runs: [],
      }
      steps.push(step)
      this.places.set(step.address, {kind: 'generate', step})
      if (command.deferred) {
        const opened = this.recall(step.address)?.opened
        if (opened) this.record(step.address, {opened})
        else step.unopened = true
      }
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
        this.places.set(step.address, {kind: 'store'})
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

  private read(name: string, {run, context}: Frame): Known {
    const known =
      name !== '$roll'
        ? context.get(name)
        : run.total !== undefined
          ? totalOf(run)
          : undefined
    if (!known) throw new RollError(`There is no value called ${name} here.`)
    return known
  }

  /** The number a value stands for: a scale's name wins over a stored value. */
  private value(
    value: Value,
    frame: Frame,
    /** Where any dice in it are recorded. */
    address: Address,
    scale?: string[],
  ): Known & {dice?: RolledDice; fixed?: boolean} {
    if (value.kind === 'number') return {value: value.value, fixed: true}
    if (value.kind === 'dice') {
      const dice = this.dice(value.formula, address)
      return {value: dice.total, from: address, dice}
    }
    const position = scale?.indexOf(value.name) ?? -1
    return position === -1
      ? this.read(value.name, frame)
      : {value: position + 1, fixed: true}
  }

  private store(
    op: StoreCommand['op'],
    name: string,
    written: Value,
    step: StoreStep,
    frame: Frame,
  ): void {
    const {value, dice, fixed, from} = this.value(
      written,
      frame,
      step.address,
      frame.scope.scales.get(name),
    )
    if (dice) step.dice = dice
    const old = op === 'set' ? undefined : this.read(name, frame)
    step.value = old ? old.value + (op === 'add' ? value : -value) : value
    const known = {
      value: step.value,
      // A row that writes a fixed number was picked by the run's own roll.
      from:
        from ??
        old?.from ??
        (fixed && step.ofRow ? totalOf(frame.run).from : undefined),
    }
    frame.context.set(name, known)
    frame.wrote.set(name, known)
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

    const known = (
      option: 'rollCount' | 'total' | 'modifier',
    ): Known | undefined => {
      const value = link[option]
      return value && this.value(value, frame, `${step.address} > ${option}`)
    }
    const count = known('rollCount')?.value ?? 1
    if (count < 0) throw new RollError(`It can't be rolled ${count} times.`)
    const order: Order = {
      options: {dice: link.dice, title: link.title},
      total: known('total'),
      modifier: known('modifier')?.value,
      refuses: this.refusals(link, frame),
      taken: link.unique && {all: new Set(), rolled: new Set()},
    }

    const context = new Map(frame.context)
    const {scales} = this.tables.scopeOf(rollable)
    for (const {name, value} of link.with ?? [])
      context.set(
        name,
        this.value(
          value,
          frame,
          `${step.address} > with ${name}`,
          scales.get(name),
        ),
      )

    const numbers = this.runNumbers(step.address, count)
    const owner = this.places.has(step.address) && link.rollCount
    // What is already rolled goes first, so that a unique roll made now avoids
    // it too, whichever comes first in the result.
    const isRolled = (run: number): number => {
      const {dice, row} = this.before[`${step.address}#${run}`] ?? {}
      return dice || row ? 0 : 1
    }
    if (link.unique) numbers.sort((a, b) => isRolled(a) - isRolled(b) || a - b)

    for (const run of numbers) {
      if (this.question) break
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
        held: frame.held,
        ...(owner && {owner: step.address}),
      })
      step.runs.push(done.run)
      step.runs.sort((a, b) => a.number - b.number)
      for (const {name, from} of link.export ?? []) {
        const value = done.wrote.get(from)
        if (value === undefined) continue
        frame.context.set(name, value)
        frame.wrote.set(name, value)
      }
    }
  }

  /** The runs a roll count asks for, with those a person added or removed. */
  private runNumbers(address: Address, count: number): number[] {
    const numbers = new Set(
      Array.from({length: count}, (_, index) => index + 1),
    )
    const place = this.places.get(address)
    if (place?.kind !== 'generate' || !place.step.counted) return [...numbers]
    place.count = count
    const {added, removed} = this.recall(address) ?? {}
    if (added) this.record(address, {added})
    if (removed) this.record(address, {removed})
    for (const run of added ?? []) numbers.add(run)
    for (const run of removed ?? []) numbers.delete(run)
    return [...numbers].sort((a, b) => a - b)
  }

  private refusals({ignore}: GenerateOptions, frame: Frame): Order['refuses'] {
    if (!ignore?.length) return undefined
    const ranges = ignore.map((item): Range => {
      if (item.kind === 'range') return item
      const value =
        item.kind === 'number' ? item.value : this.read(item.name, frame).value
      return {from: value, to: value}
    })
    return (total) => ranges.some(({from, to}) => total >= from && total <= to)
  }

  private text(command: TextCommand, step: TextStep, frame: Frame): void {
    const {text, pinned} = this.recall(step.address) ?? {}
    if (text !== undefined) {
      step.typed = text
      this.record(step.address, {text})
    }
    if (pinned) {
      step.pinned = true
      this.record(step.address, {pinned})
    }
    let percentLeft: number | undefined
    let diceParts = 0
    const errors: string[] = []
    for (const part of command.parts) {
      if (this.question) break
      if (part.kind === 'dice') diceParts++
      try {
        if (part.kind === 'percent' && percentLeft === undefined)
          step.percent = percentLeft = this.dice(
            'd100',
            `${step.address} > %`,
          ).total
        const chosen =
          part.kind === 'percent' &&
          percentLeft! > 0 &&
          percentLeft! <= part.chance
        if (part.kind === 'percent') percentLeft! -= part.chance
        step.parts.push(this.part(part, {chosen, diceParts}, step, frame))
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
    /** Whether it is the percent text that came up; which dice these are. */
    {chosen, diceParts}: {chosen: boolean; diceParts: number},
    step: TextStep,
    frame: Frame,
  ): Part {
    switch (part.kind) {
      case 'literal':
        return {kind: 'prose', text: part.text}
      case 'dice':
        return {
          kind: 'dice',
          ...this.dice(
            part.formula,
            `${step.address} > dice${diceParts > 1 ? ` ${diceParts}` : ''}`,
          ),
        }
      case 'value': {
        const {value} = this.read(part.name, frame)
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
        const text = this.question ? '' : texts[(part.index ?? 1) - 1]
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

/** `$roll`, once there is a total. */
const totalOf = ({total, decidedBy, address}: Run): Known => ({
  value: total!,
  from: decidedBy ?? address,
})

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
