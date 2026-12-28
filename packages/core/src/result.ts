/** What rolling gives back: a tree of runs and steps (`CONTEXT.md`). */
import type {RolledDice} from './dice.ts'
import type {Range} from './model.ts'
import type {RecordedItem} from './recording.ts'

export type Values = Record<string, number>

/**
 * Names a run or step by what it is, from the root down:
 * `#1 > 5-8:/inn/rumour#2 > 3:text`. A run is `#` and its number. A step is
 * the part of the run it belongs to (`fallback`, `do` for the table's or
 * bundle's own body, or the row's range), then its target or its kind. Later
 * steps alike in one body are numbered: `do:text 2`.
 */
export type Address = string

export type Result = {
  root: Run
  /** The runs and steps that hold an error. */
  errors: Address[]
  /** What was recorded for places the tables no longer have. */
  orphans: RecordedItem[]
}

export type Run = {
  address: Address
  number: number
  target: {path?: string; title?: string}
  state: 'rolled' | 'picked'
  pinned: boolean
  /** Set when the run itself failed, such as a total that no row covers. */
  error?: string
  inputs: Values
  /** What the run wrote, and a caller could therefore export. */
  exports: Values
  /** Counted from 1. */
  column?: number
  dice?: RolledDice
  modifier?: number
  /** After the modifier. This is `$roll`. */
  total?: number
  /** Where the total was rolled, when a value gave it rather than dice here. */
  decidedBy?: Address
  row?: Range
  /** Rolled first, for inputs nobody filled. */
  fallbacks: Step[]
  steps: Step[]
}

export type Step = TextStep | GenerateStep | StoreStep

type StepBase = {
  address: Address
  /** Whether the row's body holds it, rather than the table's or bundle's. */
  ofRow: boolean
  error?: string
}

export type TextStep = StepBase & {
  kind: 'text'
  parts: Part[]
  plain: string
  /** What a person wrote in its place. */
  typed?: string
  pinned: boolean
  /** The d100 that decided the text's percentages. */
  percent?: number
}

export type GenerateStep = StepBase & {
  kind: 'generate'
  target: {path?: string; title?: string}
  /** Deferred, and nobody has asked for it yet. */
  unopened: boolean
  /** It sets a roll count, so runs can be added and removed. */
  counted?: true
  runs: Run[]
}

export type StoreStep = StepBase & {
  kind: 'store'
  name: string
  /** What the name holds now. Absent when storing it failed. */
  value?: number
  dice?: RolledDice
}

export type Part =
  | {kind: 'prose'; text: string}
  | ({kind: 'dice'} & RolledDice)
  | {kind: 'value'; name: string; value: number; scaleName?: string}
  | {kind: 'percent'; text: string; chance: number; chosen: boolean}
  | {
      kind: 'slot'
      name: string
      text: string
      /** The rolls that filled it, in the first text that mentions it. */
      runs: Run[]
    }

/** The text a row shows: what fills a slot, and what heads its outline. */
export const rowStep = (run: Run): TextStep | undefined =>
  run.steps.find((step) => step.kind === 'text' && step.ofRow) as
    TextStep | undefined

/** The runs that filled a text's slots, unless something was typed over it. */
export const slotRuns = (step: TextStep): Run[] =>
  step.typed === undefined
    ? step.parts.flatMap((part) => (part.kind === 'slot' ? part.runs : []))
    : []

export const shownText = (step: TextStep): string => step.typed ?? step.plain

/** A part as plain text. */
export const printPart = (part: Part): string => {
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
