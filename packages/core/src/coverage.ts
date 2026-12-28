/** Checks a table's ranges against its dice: gaps, overlaps, and strays. */
import {possibleTotals} from './dice.ts'
import type {Range, Row, Table} from './model.ts'
import {printRange} from './notation.ts'
import {rangesOf} from './tables.ts'

type Found = {row?: Row; message: string}

const list = (totals: number[]): string => {
  const ranges: Range[] = []
  for (const total of totals.sort((a, b) => a - b)) {
    const last = ranges.at(-1)
    if (last && last.to === total - 1) last.to = total
    else ranges.push({from: total, to: total})
  }
  const shown = ranges.slice(0, 5).map(printRange).join(', ')
  return ranges.length > 5 ? `${shown} and more` : shown
}

/**
 * @param columns the columns' names, or none
 * @param adjusted whether something rolls the table with a modifier, a total
 *   or other dice, so that totals its own dice can't give are to be expected
 */
export const checkCoverage = (
  table: Table,
  columns: string[] | undefined,
  adjusted: boolean,
): Found[] => {
  const {dice, rows} = table
  const ranged = rows[0].ranges !== undefined
  if (!dice && ranged && !adjusted)
    return [
      {
        message:
          'The rows have ranges, but the table has no dice, and nothing rolls it with dice or a total.',
      },
    ]
  if (!dice && !ranged) return []

  return (columns ?? [undefined]).flatMap((name, column) => {
    const found: Found[] = []
    const where = name === undefined ? '' : ` in the column ${name}`
    const covered = rows
      .flatMap((row, index) => {
        const range = rangesOf(row, index)[column]
        return range ? [{row, ...range}] : []
      })
      .sort((a, b) => a.from - b.from)
    if (covered.length === 0) return [{message: `No row has a range${where}.`}]

    const gaps: Range[] = []
    let reached = covered[0]
    for (const next of covered.slice(1)) {
      if (next.from <= reached.to)
        found.push({
          row: next.row,
          message: `${printRange(next)} overlaps ${printRange(reached)}${where}.`,
        })
      else if (next.from > reached.to + 1)
        gaps.push({from: reached.to + 1, to: next.from - 1})
      if (next.to > reached.to) reached = next
    }

    // Something else may roll any total between the first row and the last.
    const missing = new Set<number>()
    if (adjusted)
      for (const {from, to} of gaps)
        for (let total = from; total <= to; total++) missing.add(total)
    const totals = dice ? [...possibleTotals(dice)] : []
    for (const total of totals)
      if (!covered.some(({from, to}) => total >= from && total <= to))
        missing.add(total)
    if (missing.size)
      found.push({message: `No row covers ${list([...missing])}${where}.`})
    if (adjusted) return found
    const lowest = Math.min(...totals)
    const highest = Math.max(...totals)
    for (const {row, from, to} of covered)
      if (from < lowest || to > highest)
        found.push({
          row,
          message: `${printRange({from, to})} goes past what ${dice} can roll (${lowest}-${highest})${where}.`,
        })
    return found
  })
}
