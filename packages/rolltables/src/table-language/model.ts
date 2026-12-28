/**
 * PROTOTYPE — the v3 core model as data (ADR-0001), as far as a table file
 * describes it. Both written forms compile to it: v3 YAML (`yaml.ts`) and the
 * table language (`parse.ts`). No engine reads it yet.
 *
 * Vocabulary is in `CONTEXT.md`.
 */

/** A number, dice to roll, or a name: a stored value or a scale's value. */
export type Value =
  | {kind: 'number'; value: number}
  | {kind: 'dice'; formula: string}
  | {kind: 'name'; name: string}

export type IgnoreItem =
  | {kind: 'number'; value: number}
  | {kind: 'range'; from: number; to: number}
  | {kind: 'name'; name: string}

export type TextPart =
  | {kind: 'literal'; text: string}
  | {kind: 'dice'; formula: string}
  | {kind: 'value'; name: string}
  | {kind: 'percent'; text: string; chance: number}
  | {kind: 'slot'; name: string; index?: number; letterCase?: 'lower' | 'upper'}

export type TextCommand = {type: 'text'; parts: TextPart[]}

export type StoreCommand = {
  type: 'store'
  op: 'set' | 'add' | 'subtract'
  values: {name: string; value: Value}[]
}

export type Target = {path: string} | {inline: Table | Bundle}

export type GenerateOptions = {
  rollCount?: Value
  unique?: true
  ignore?: IgnoreItem[]
  modifier?: Value
  total?: Value
  dice?: string
  title?: string
  deferred?: true
  /** `name` is the caller's name for it, `from` the target run's. */
  export?: {name: string; from: string}[]
  with?: {name: string; value: Value}[]
}

export type GenerateCommand = {
  type: 'generate'
  target: Target
} & GenerateOptions

export type Command = TextCommand | GenerateCommand | StoreCommand

export type Range = {from: number; to: number}

export type Row = {
  /** One per column, null where the row has none. Absent when rows are numbered in order. */
  ranges?: (Range | null)[]
  /** The row's own text, if it has any, is the first command. */
  body: Command[]
}

export type Slot = {name: string; target: Target} & GenerateOptions

export type Columns =
  {input: string; names: string[]} | {input: string; scale: string}

type Shared = {
  title?: string
  instructions?: string
  inputs?: string[]
  scales?: {name: string; path: string}[]
  fallbacks?: (GenerateCommand | StoreCommand)[]
}

export type Table = Shared & {
  kind: 'table'
  dice?: string
  choose?: string
  stores?: string
  columns?: Columns
  slots?: Slot[]
  /** Run on every roll, before the row's own body. */
  body?: Command[]
  rows: Row[]
}

export type Bundle = Shared & {kind: 'bundle'; body: Command[]}

export type Scale = {kind: 'scale'; title?: string; names: string[]}

/** What one file holds. */
export type TableFile = Table | Bundle | Scale

export type Problem = {
  message: string
  /** Counted from 1; set by the table language parser. */
  line?: number
  column?: number
  /** Where in a YAML file, such as `rows[2].do[0]`. */
  where?: string
}

export type Loaded = {file?: TableFile; problems: Problem[]}
