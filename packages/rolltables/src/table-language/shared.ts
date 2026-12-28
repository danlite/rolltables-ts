/**
 * PROTOTYPE — what the two written forms share: the small pieces both spell
 * the same way (values, ranges, paths, text), and the checks that turn the
 * parts of a file into a table, bundle or scale.
 */
import {
  Bundle,
  Columns,
  Command,
  GenerateCommand,
  GenerateOptions,
  Range,
  Row,
  Scale,
  Slot,
  StoreCommand,
  Table,
  TableFile,
  TextPart,
  Value,
} from './model'

/** Where something was written: a line and column, or a place in a YAML file. */
export type At = {line?: number; column?: number; where?: string}
export type Report = (message: string, at: At) => void

const DIE = String.raw`\d*d\d+(?:[kd][hl]?\d+)?(?:\*-?\d+)?`
const DICE = new RegExp(`^-?(?:${DIE}|\\d+)(?:[+-](?:${DIE}|\\d+))*$`, 'i')

/** Dice as v2 reads them: `d6`, `2d6+1`, `d12+d8`, `2d6kl1`, `2d10*25`. */
export const isDice = (text: string): boolean =>
  DICE.test(text) && /d\d/i.test(text)

export const isNumber = (text: string): boolean => /^[+-]?\d+$/.test(text)

/** A name a value can be stored under. `$roll` and its kind are read-only. */
export const isName = (text: string): boolean =>
  /^[A-Za-z][A-Za-z0-9_]*$/.test(text) && !isDice(text)

export const isReadableName = (text: string): boolean =>
  isName(text) || /^\$[A-Za-z][A-Za-z0-9_]*$/.test(text)

export const isPath = (text: string): boolean =>
  /^(?:\.{1,2}\/|\$\/|\/)\S+$/.test(text)

/**
 * A number, dice, or a name. A name may be several words, since a scale's
 * values can be ("Very hot"); which it is gets settled when a library loads.
 */
export const readValue = (text: string): Value | undefined => {
  const trimmed = text.trim().replace(/\s+/g, ' ')
  if (isNumber(trimmed)) return {kind: 'number', value: parseInt(trimmed, 10)}
  if (isDice(trimmed)) return {kind: 'dice', formula: trimmed}
  if (/^[$A-Za-z]/.test(trimmed) && !/[=,]/.test(trimmed))
    return {kind: 'name', name: trimmed}
  return undefined
}

export const printValue = (value: Value): string =>
  value.kind === 'number'
    ? String(value.value)
    : value.kind === 'dice'
      ? value.formula
      : value.name

const rollNumber = (digits: string): number =>
  digits === '00' ? 100 : parseInt(digits, 10)

/** `7`, `1-4`, `01–10`. Books print 100 as `00`, so that is read as 100. */
export const readRange = (text: string): Range | string => {
  const match = text.match(/^(\d+)(?:[-–—](\d+))?$/)
  if (!match) {
    return /^\d+[-–—+]$|^[-–—]\d+$/.test(text)
      ? `"${text}" has only one end. Write the number on its own: a total past either end of a table already picks its first or last row.`
      : `Can't read "${text}" as a range. Write one number (7) or two (1-4).`
  }
  const from = rollNumber(match[1])
  const to = match[2] === undefined ? from : rollNumber(match[2])
  if (to < from) return `The range "${text}" runs backwards.`
  return {from, to}
}

/** A row's ranges, one per column: `1-4`, `01-60/01-20`, `—/21-100`. */
export const readRanges = (text: string): (Range | null)[] | string => {
  const ranges: (Range | null)[] = []
  for (const cell of text.split('/')) {
    if (/^[-–—]$/.test(cell)) {
      ranges.push(null)
      continue
    }
    const range = readRange(cell)
    if (typeof range === 'string') return range
    ranges.push(range)
  }
  return ranges
}

/**
 * Text as both forms write it: `[[2d6]]`, `[[guests]]`, `[[elf (26%)]]` and
 * `[Slot]`, `[Slot:2:lower]`. Everything else is literal, brackets included.
 */
export const parseText = (
  text: string,
  report: (message: string, offset: number) => void,
): TextPart[] => {
  const parts: TextPart[] = []
  const literal = (chunk: string) => {
    const last = parts[parts.length - 1]
    if (last && last.kind === 'literal') last.text += chunk
    else parts.push({kind: 'literal', text: chunk})
  }

  let i = 0
  while (i < text.length) {
    if (text.startsWith('[[', i)) {
      const end = text.indexOf(']]', i + 2)
      if (end === -1) {
        report('"[[" has no closing "]]".', i)
        literal(text.slice(i))
        break
      }
      const inside = text.slice(i + 2, end).trim()
      const percent = inside.match(/^(.*\S)\s*\((\d+)%\)$/)
      if (percent) {
        parts.push({
          kind: 'percent',
          text: percent[1],
          chance: parseInt(percent[2], 10),
        })
      } else if (isDice(inside)) {
        parts.push({kind: 'dice', formula: inside})
      } else if (isReadableName(inside)) {
        parts.push({kind: 'value', name: inside})
      } else {
        report(
          `Can't read "[[${inside}]]". It should hold dice ([[2d6]]), a value's name ([[guests]]) or percent text ([[elf (26%)]]).`,
          i,
        )
        literal(text.slice(i, end + 2))
      }
      i = end + 2
      continue
    }

    const slot =
      text[i] === '['
        ? text
            .slice(i)
            .match(/^\[([A-Za-z][A-Za-z0-9 _'’-]*)((?::[^\]:[]*)*)\]/)
        : null
    if (slot) {
      const part: TextPart = {kind: 'slot', name: slot[1].trim()}
      let understood = true
      for (const option of slot[2].split(':').slice(1)) {
        if (/^[1-9]\d*$/.test(option)) part.index = parseInt(option, 10)
        else if (option === 'lower' || option === 'upper')
          part.letterCase = option
        else {
          report(
            `Can't read ":${option}" on the slot [${part.name}]. A slot takes a number (:2), :lower or :upper.`,
            i,
          )
          understood = false
        }
      }
      if (understood) parts.push(part)
      else literal(slot[0])
      i += slot[0].length
      continue
    }

    literal(text[i])
    i++
  }
  return parts
}

export const printText = (parts: TextPart[]): string =>
  parts
    .map((part) => {
      switch (part.kind) {
        case 'literal':
          return part.text
        case 'dice':
          return `[[${part.formula}]]`
        case 'value':
          return `[[${part.name}]]`
        case 'percent':
          return `[[${part.text} (${part.chance}%)]]`
        case 'slot':
          return `[${[part.name, part.index, part.letterCase]
            .filter((piece) => piece !== undefined)
            .join(':')}]`
      }
    })
    .join('')

/** Combinations the glossary rules out, whichever form wrote them. */
export const checkGenerate = (
  options: GenerateOptions,
  report: Report,
  at: At,
): void => {
  if (options.total) {
    const clashes = [
      options.dice !== undefined && 'dice',
      options.ignore && 'ignore',
      options.unique && 'unique',
      options.rollCount && 'a roll count',
    ].filter(Boolean)
    if (clashes.length)
      report(
        `total picks the row in place of dice, so it can't be combined with ${clashes.join(', ')}.`,
        at,
      )
  }
  if (options.export && options.rollCount)
    report("A roll that sets a roll count can't export.", at)
  if (options.export && options.deferred)
    report("A deferred roll can't export.", at)
}

/** The parts of one file or inline rollable, before they are checked. */
export type Draft = {
  at: At
  title?: string
  dice?: string
  instructions?: string
  choose?: string
  inputs?: string[]
  scales?: {name: string; path: string}[]
  stores?: string
  columns?: Columns
  slots: Slot[]
  fallbacks: (GenerateCommand | StoreCommand)[]
  body: Command[]
  rows: Row[]
  rowAt: At[]
  scale?: string[]
}

export const emptyDraft = (at: At): Draft => ({
  at,
  slots: [],
  fallbacks: [],
  body: [],
  rows: [],
  rowAt: [],
})

const checkRows = (draft: Draft, report: Report): void => {
  const ranged = draft.rows[0].ranges !== undefined
  const declared =
    draft.columns && 'names' in draft.columns
      ? draft.columns.names.length
      : undefined
  const expected =
    declared ?? (draft.columns ? draft.rows[0].ranges?.length : undefined) ?? 1

  draft.rows.forEach((row, index) => {
    const at = draft.rowAt[index]
    if ((row.ranges !== undefined) !== ranged) {
      report(
        "Some rows have a range and some don't. Give every row a range, or none of them.",
        at,
      )
      return
    }
    // An empty list marks ranges that couldn't be read, reported already.
    if (!row.ranges || row.ranges.length === 0) return
    if (row.ranges.length !== expected) {
      report(
        draft.columns
          ? `This row has ${row.ranges.length} ranges, but the table has ${expected} columns.`
          : 'This row has ranges for several columns, but the table declares no columns.',
        at,
      )
    } else if (row.ranges.every((range) => range === null)) {
      report('A row needs a range in at least one column.', at)
    }
  })
}

/** Lists that stay even when empty; the rest are left out, like unset keys. */
const keep = ['rows', 'names']

const defined = <T extends object>(object: T): T => {
  const result = {} as Record<string, unknown>
  for (const [key, value] of Object.entries(object)) {
    if (value === undefined) continue
    if (Array.isArray(value) && value.length === 0 && !keep.includes(key))
      continue
    result[key] = value
  }
  return result as T
}

/** Turns the parts into a table, bundle or scale, reporting what doesn't fit. */
export const finish = (draft: Draft, report: Report): TableFile | undefined => {
  const {at} = draft

  if (draft.scale) {
    const extras = [
      draft.dice !== undefined && 'dice',
      draft.choose !== undefined && 'choose',
      draft.instructions !== undefined && 'instructions',
      draft.inputs && 'inputs',
      draft.scales && 'scales',
      draft.stores !== undefined && 'stores',
      draft.columns && 'columns',
      draft.slots.length && 'slots',
      draft.fallbacks.length && 'fallbacks',
      draft.body.length && 'commands',
      draft.rows.length && 'rows',
    ].filter(Boolean)
    if (extras.length)
      report(
        `A scale holds only a title and its values, but this also has ${extras.join(', ')}.`,
        at,
      )
    const scale: Scale = {kind: 'scale', title: draft.title, names: draft.scale}
    return defined(scale)
  }

  const shared = {
    title: draft.title,
    instructions: draft.instructions,
    inputs: draft.inputs,
    scales: draft.scales,
    fallbacks: draft.fallbacks,
  }

  if (draft.rows.length) {
    checkRows(draft, report)
    const table: Table = {
      kind: 'table',
      ...shared,
      dice: draft.dice,
      choose: draft.choose,
      stores: draft.stores,
      columns: draft.columns,
      slots: draft.slots,
      body: draft.body,
      rows: draft.rows,
    }
    return defined(table)
  }

  if (draft.body.length) {
    const tableOnly = [
      draft.dice !== undefined && 'dice',
      draft.choose !== undefined && 'choose',
      draft.stores !== undefined && 'stores',
      draft.columns && 'columns',
      draft.slots.length && 'slots',
    ].filter(Boolean)
    if (tableOnly.length)
      report(
        `${tableOnly.join(', ')} only ${tableOnly.length > 1 ? 'apply' : 'applies'} to a table, and this has no rows.`,
        at,
      )
    const bundle: Bundle = {kind: 'bundle', ...shared, body: draft.body}
    return defined(bundle)
  }

  report(
    'Nothing to roll: a table needs rows, and a bundle needs commands.',
    at,
  )
  return undefined
}
