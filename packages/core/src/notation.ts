/** The small pieces a table file is written with: values, ranges, paths, text. */
import {isDice} from './dice.ts'
import type {Range, TextPart, Value} from './model.ts'

export const isNumber = (text: string): boolean => /^[+-]?\d+$/.test(text)

/** A name a value can be stored under. `$roll` and its kind are read-only. */
export const isName = (text: string): boolean =>
  /^[A-Za-z][A-Za-z0-9_]*$/.test(text) && !/^d\d/i.test(text)

export const isReadableName = (text: string): boolean =>
  isName(text) || /^\$[A-Za-z][A-Za-z0-9_]*$/.test(text)

export const isPath = (text: string): boolean =>
  /^(?:\.{1,2}\/|\$\/|\/)\S/.test(text)

/**
 * A number, dice, or a name. A name may be several words, since a scale's
 * names can be ("Very hot"); `library.ts` checks those against the scale.
 */
export const readValue = (text: string): Value | undefined => {
  const trimmed = text.trim().replace(/\s+/g, ' ')
  if (isNumber(trimmed)) return {kind: 'number', value: parseInt(trimmed, 10)}
  if (isDice(trimmed)) return {kind: 'dice', formula: trimmed}
  if (/^[$\p{L}]/u.test(trimmed)) return {kind: 'name', name: trimmed}
  return undefined
}

export const printValue = (value: Value): string =>
  value.kind === 'number'
    ? String(value.value)
    : value.kind === 'dice'
      ? value.formula
      : value.name

// Books print 100 as `00`.
const rollNumber = (digits: string): number =>
  digits === '00' ? 100 : parseInt(digits, 10)

/** `7`, `1-4`, `01–10`. Returns what is wrong when it can't be read. */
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

export const printRange = ({from, to}: Range): string =>
  from === to ? String(from) : `${from}-${to}`

/** A row's ranges, one per column: `1-4`, `01-60/01-20`, `—/21-100`. */
export const readRanges = (text: string): (Range | null)[] | string => {
  const ranges: (Range | null)[] = []
  for (const cell of text.split('/')) {
    if (/^[-–—]$/.test(cell.trim())) {
      ranges.push(null)
      continue
    }
    const range = readRange(cell.trim())
    if (typeof range === 'string') return range
    ranges.push(range)
  }
  return ranges
}

const SLOT = /\[([A-Za-z][A-Za-z0-9 _'’-]*)((?::[^\]:[]*)*)\]/y

export const isSlotName = (text: string): boolean =>
  /^[A-Za-z][A-Za-z0-9 _'’-]*$/.test(text)

/**
 * `[[2d6]]`, `[[guests]]`, `[[elf (26%)]]`, `[Slot]` and `[Slot:2:lower]`.
 * Everything else is literal, brackets included. `slots` are those the table
 * declares: with none, single brackets are ordinary text.
 */
export const parseText = (
  text: string,
  slots: ReadonlySet<string>,
  report: (message: string) => void,
): TextPart[] => {
  const parts: TextPart[] = []
  const literal = (chunk: string) => {
    const last = parts.at(-1)
    if (last?.kind === 'literal') last.text += chunk
    else parts.push({kind: 'literal', text: chunk})
  }

  let at = 0
  while (at < text.length) {
    if (text.startsWith('[[', at)) {
      const end = text.indexOf(']]', at + 2)
      if (end === -1) {
        report('"[[" has no closing "]]".')
        literal(text.slice(at))
        break
      }
      const inside = text.slice(at + 2, end).trim()
      const percent = inside.match(/^(.*\S)\s*\((\d+)%\)$/s)
      if (percent)
        parts.push({
          kind: 'percent',
          text: percent[1],
          chance: parseInt(percent[2], 10),
        })
      else if (isDice(inside)) parts.push({kind: 'dice', formula: inside})
      else if (isReadableName(inside)) parts.push({kind: 'value', name: inside})
      else
        report(
          `Can't read "[[${inside}]]". It should hold dice ([[2d6]]), a value's name ([[guests]]) or percent text ([[elf (26%)]]).`,
        )
      at = end + 2
      continue
    }

    SLOT.lastIndex = at
    const slot = slots.size > 0 ? SLOT.exec(text) : null
    if (slot) {
      at += slot[0].length
      const part: TextPart = {kind: 'slot', name: slot[1].trim()}
      if (!slots.has(part.name)) {
        report(
          `The text uses the slot [${part.name}], but the table's slots are ${[...slots].join(', ')}.`,
        )
        continue
      }
      for (const option of slot[2].split(':').slice(1)) {
        if (/^[1-9]\d*$/.test(option)) part.index = parseInt(option, 10)
        else if (option === 'lower' || option === 'upper')
          part.letterCase = option
        else
          report(
            `Can't read ":${option}" on the slot [${part.name}]. A slot takes a number (:2), :lower or :upper.`,
          )
      }
      parts.push(part)
      continue
    }

    literal(text[at])
    at++
  }

  const chances = parts.reduce(
    (sum, part) => sum + (part.kind === 'percent' ? part.chance : 0),
    0,
  )
  if (chances > 100)
    report(`The percentages in this text add up to ${chances}%, over 100%.`)
  return parts
}

/** Text as it was written. */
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
