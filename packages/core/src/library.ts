import type {Range, Rollable} from './model.ts'
import {printValue} from './notation.ts'
import type {Result, Values} from './result.ts'
import {roll, type RollOptions} from './roll.ts'
import {
  inputsOf,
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

/** Every rollable read from the files a host gave, and the problems found. */
export type Library = {
  problems: Problem[]
  list(): {path: string; title?: string}[]
  describe(path: string): Description
  run(path: string, inputs?: Values, options?: RollOptions): Outcome
}

export type Outcome = {result: Result}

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

export const load = (files: SourceFile[]): Library => {
  const tables = readTables(files)
  return {
    problems: tables.problems,
    list: () => [...tables.rollables].map(([path, {title}]) => ({path, title})),
    describe: (path) => describe(tables, path),
    run: (path, inputs = {}, options = {}) => {
      const rollable = find(tables, path)
      checkInputs(rollable, inputs)
      return {
        result: roll(tables, pathOfFile(path), rollable, inputs, options),
      }
    },
  }
}
