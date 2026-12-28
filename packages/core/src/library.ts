import {applyEdit, type Edit, rerollsAt} from './edit.ts'
import type {Range, Rollable} from './model.ts'
import {printValue} from './notation.ts'
import {pinsIn, type Recording} from './recording.ts'
import type {Address, Result, Values} from './result.ts'
import {
  type Question,
  randomDie,
  roll,
  type Rolled,
  type RollOptions,
} from './roll.ts'
import {
  inputsOf,
  type Links,
  pathOfFile,
  rangesOf,
  type Problem,
  readTables,
  rowText,
  type SourceFile,
  type Tables,
} from './tables.ts'

export type Description = {
  path: string
  title?: string
  instructions?: string
  inputs: InputInfo[]
  /** The input that picks the column, and the columns' names. */
  columns?: {input: string; names: string[]}
  /** What to ask when a person is offered the choice of row. */
  choiceHint?: string
  /** One range for each column; a table without columns has one. */
  rows?: {ranges: (Range | null)[]; text: string}[]
}

export type InputInfo = {
  name: string
  /** The names it can take; its value is a position in them, from 1. */
  scale?: string[]
  /** What fills it when nobody does, such as `1d3` or `./background`. */
  fallback?: string
}

/** A rollable in a library's list, with how it is linked to the others. */
export type Listed = {path: string; title?: string} & Links

/** Every rollable read from the files a host gave, and the problems found. */
export type Library = {
  problems: Problem[]
  list(): Listed[]
  describe(path: string): Description
  run(path: string, inputs?: Values, options?: RollOptions): Outcome
  /** Gives the same result again, as far as the tables are still the same. */
  replay(saved: Saved, options?: RollOptions): Outcome | Unavailable
  /**
   * Changes one part of a saved roll, which itself is left as it was. What the
   * change leaves no place for is dropped; `removedPins` are the pins among it.
   */
  edit(
    saved: Saved,
    edit: Edit,
    options?: RollOptions,
  ): Outcome & {removedPins: Address[]}
}

/** All that a host has to keep to show a roll again or change it. */
export type Saved = {
  path: string
  inputs: Values
  recording: Recording
  /** The host's own label for the version of the tables, kept as it is. */
  contentVersion?: string
}

export type Outcome = {
  result: Result
  saved: Saved
  /** Set when the roll has stopped for a person to choose. */
  question?: Question
  /** Where dice were rolled this time, rather than taken from a recording. */
  fresh: Address[]
}

/** Why there is nothing to show of a saved roll. */
export type Unavailable = {unavailable: string}

const fallbackFor = (rollable: Rollable, input: string): string | undefined => {
  for (const command of rollable.fallbacks ?? []) {
    if (command.type === 'store') {
      const stored = command.values.find(({name}) => name === input)
      if (stored) return printValue(stored.value)
    } else if (command.export?.some(({name}) => name === input)) {
      const {target, title} = command
      return (
        title ??
        ('path' in target ? target.path : target.inline.title) ??
        'a roll'
      )
    }
  }
  return undefined
}

const describe = (tables: Tables, path: string): Description => {
  const rollable = find(tables, path)
  const {scales, columns} = tables.scopeOf(rollable)
  const table = rollable.kind === 'table' ? rollable : undefined
  return {
    path: pathOfFile(path),
    title: rollable.title,
    instructions: rollable.instructions,
    inputs: inputsOf(rollable).map((name) => ({
      name,
      scale: scales.get(name),
      fallback: fallbackFor(rollable, name),
    })),
    columns,
    choiceHint: table?.choose,
    rows: table?.rows.map((row, index) => ({
      ranges: rangesOf(row, index),
      text: rowText(row.body),
    })),
  }
}

/** Throws for a path that can't be rolled: that is a host's mistake. */
const find = (tables: Tables, path: string): Rollable => {
  const rollable = tables.rollables.get(pathOfFile(path))
  if (!rollable) throw new Error(`There is nothing to roll at ${path}.`)
  return rollable
}

const checkInputs = (rollable: Rollable, inputs: Values): void => {
  const declared = inputsOf(rollable)
  for (const [name, value] of Object.entries(inputs)) {
    if (!declared.includes(name))
      throw new Error(`"${name}" is not an input of this rollable.`)
    if (!Number.isInteger(value))
      throw new Error(`The input ${name} needs a whole number.`)
  }
}

const outcome = (
  saved: Saved,
  {result, recording, question, fresh}: Rolled,
): Outcome => ({
  result,
  saved: {...saved, recording},
  ...(question && {question}),
  fresh,
})

/** Forgets some of what a roll had no use for. */
const drop = (
  {unused, recording, result}: Rolled,
  goes: (address: Address) => boolean,
): void => {
  const gone = new Set(unused.filter(goes))
  for (const address of gone) delete recording[address]
  result.orphans = result.orphans.filter(({address}) => !gone.has(address))
}

export const load = (files: SourceFile[]): Library => {
  const tables = readTables(files)
  /** Rolls something saved, without the inputs that it no longer has. */
  const rollSaved = (
    {path, inputs, recording}: Saved,
    options: Parameters<typeof roll>[5],
  ): Rolled => {
    const rollable = find(tables, path)
    const declared = inputsOf(rollable)
    const known = Object.entries(inputs).filter(([name]) =>
      declared.includes(name),
    )
    const rolled = roll(
      tables,
      pathOfFile(path),
      rollable,
      Object.fromEntries(known),
      recording,
      options,
    )
    if (!rolled.question)
      drop(rolled, (address) => recording[address].loose === true)
    return rolled
  }

  return {
    problems: tables.problems,
    list: () =>
      [...tables.rollables].map(([path, {title}]) => ({
        path,
        title,
        ...tables.links.get(path)!,
      })),
    describe: (path) => describe(tables, path),
    run: (path, inputs = {}, options = {}) => {
      checkInputs(find(tables, path), inputs)
      const saved = {path: pathOfFile(path), inputs, recording: {}}
      return outcome(saved, rollSaved(saved, options))
    },
    replay: (saved, options = {}) =>
      tables.rollables.has(pathOfFile(saved.path))
        ? outcome(saved, rollSaved(saved, options))
        : {unavailable: `There is nothing to roll at ${saved.path}.`},
    edit: (saved, asked, options = {}) => {
      // Finds what is at each address. Past an open question, or where the
      // tables have changed, this makes up the dice, as nobody will see them.
      let throws = 0
      const before = rollSaved(saved, {
        dice: (sides) => (throws++ % sides) + 1,
      })
      const edit =
        asked.do === 'reroll'
          ? {...asked, at: rerollsAt(saved.recording, before.places, asked.at)}
          : asked
      const recording = applyEdit(
        saved.recording,
        before.places,
        edit,
        options.dice ?? randomDie,
      )
      const after = rollSaved(
        {...saved, recording},
        {...options, ...(edit.do === 'reroll' && {rollAt: edit.at})},
      )
      // What had no place even before the edit is not for it to drop.
      const orphaned = new Set(before.unused)
      if (!after.question) drop(after, (address) => !orphaned.has(address))
      else
        for (const address of after.unused)
          if (!orphaned.has(address))
            after.recording[address] = {
              ...after.recording[address],
              loose: true,
            }
      return {
        ...outcome(saved, after),
        removedPins: pinsIn(saved.recording).filter(
          (address) => !after.recording[address]?.pinned,
        ),
      }
    },
  }
}
