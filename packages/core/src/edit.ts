/** The changes a person can make to a roll, one part at a time. */
import type {Die} from './dice.ts'
import type {Range} from './model.ts'
import {printRange} from './notation.ts'
import {
  forget,
  isWithin,
  pinsIn,
  type Recorded,
  type Recording,
} from './recording.ts'
import type {Address} from './result.ts'
import type {Place, Places} from './roll.ts'
import {rangesOf} from './tables.ts'

export type Edit =
  /**
   * Rolls it again. This also answers a question with "just roll it". A run
   * that rolled nothing itself has the value that decided it rolled instead.
   */
  | {do: 'reroll'; at: Address}
  /** Chooses a run's row, and its total too if it matters. */
  | {do: 'pick'; at: Address; row: Range; total?: number}
  /** Replaces a text, or with null puts back what it was. */
  | {do: 'type'; at: Address; text: string | null}
  | {do: 'pin'; at: Address; pinned: boolean}
  /** Rolls a deferred generate. */
  | {do: 'open'; at: Address}
  /** Adds a run to a generate that sets a roll count. */
  | {do: 'addRun'; at: Address}
  /** Takes away one of its runs. */
  | {do: 'removeRun'; at: Address}

const pick = (
  place: Place | undefined,
  {at, row, total}: Edit & {do: 'pick'},
  die: Die,
): Recorded => {
  if (place?.kind !== 'run' || place.rollable.kind !== 'table')
    throw new Error(`There is no table's run at ${at} to pick a row for.`)
  const {column} = place.run
  const has = place.rollable.rows.some((one, index) => {
    const range = rangesOf(one, index)[(column ?? 1) - 1]
    return range?.from === row.from && range.to === row.to
  })
  if (!has) throw new Error(`The run at ${at} has no row ${printRange(row)}.`)
  if (total !== undefined && !(total >= row.from && total <= row.to))
    throw new Error(`${total} is not in the row ${printRange(row)}.`)
  const size = row.to - row.from + 1
  return {
    row: {from: row.from, to: row.to},
    total: total ?? (size === 1 ? row.from : row.from + die(size) - 1),
    ...(column !== undefined && {column}),
    picked: true,
    pinned: true,
  }
}

/**
 * Where to reroll so that something changes. A run whose total was given to it,
 * with no dice beneath it either, leads to where that total was rolled.
 */
export const rerollsAt = (
  recording: Recording,
  places: Places,
  at: Address,
): Address => {
  const place = places.get(at)
  const source = place?.kind === 'run' ? place.run.decidedBy : undefined
  if (source === undefined) return at
  const hasOwn = Object.entries(recording).some(
    ([address, {dice, row}]) => (dice || row) && isWithin(address, at),
  )
  const isHeld = pinsIn(recording).some((pin) => isWithin(source, pin))
  return hasOwn || isHeld ? at : rerollsAt(recording, places, source)
}

/**
 * The recording with an edit made to it. Replaying that gives the new result.
 * Throws for an edit that makes no sense where it is: that is a host's mistake.
 */
export const applyEdit = (
  recording: Recording,
  places: Places,
  edit: Edit,
  die: Die,
): Recording => {
  const {at} = edit
  const place = places.get(at)
  if (!place) throw new Error(`There is nothing at ${at}.`)
  const {[at]: here = {}, ...others} = recording
  /** The recording with this at the address, and nothing if it is empty. */
  const withHere = (changed: Recorded, rest = others): Recording => {
    const left = Object.entries(changed).filter(([, one]) => one !== undefined)
    return left.length ? {...rest, [at]: Object.fromEntries(left)} : rest
  }

  switch (edit.do) {
    case 'reroll': {
      const rest = forget(recording, at)
      delete rest[at]
      // It stays open: only rerolling what it is part of closes it.
      return withHere({opened: here.opened}, rest)
    }
    case 'pick':
      return withHere(pick(place, edit, die))
    case 'type':
      if (place.kind !== 'text')
        throw new Error(`There is no text at ${at} to replace.`)
      return edit.text === null
        ? withHere({...here, text: undefined, pinned: undefined})
        : withHere({...here, text: edit.text, pinned: true})
    case 'pin':
      if (place.kind !== 'run' && place.kind !== 'text')
        throw new Error(`Only a run or a text can be pinned, not ${at}.`)
      return withHere({...here, pinned: edit.pinned || undefined})
    case 'open':
      if (place.kind !== 'generate' || !place.step.unopened)
        throw new Error(`There is nothing at ${at} waiting to be opened.`)
      return withHere({...here, opened: true})
    case 'addRun': {
      if (place.kind !== 'generate' || place.count === undefined)
        throw new Error(`Runs can't be added at ${at}.`)
      const {added = [], removed = []} = here
      // A number is never used twice, even once its run is gone.
      const next = Math.max(place.count, ...added, ...removed) + 1
      return withHere({...here, added: [...added, next]})
    }
    case 'removeRun': {
      const owner = place.kind === 'run' ? place.owner : undefined
      if (place.kind !== 'run' || owner === undefined)
        throw new Error(`There is no run at ${at} that can be removed.`)
      const rest = Object.fromEntries(
        Object.entries(others).filter(([address]) => !isWithin(address, at)),
      )
      const {removed = [], ...kept} = rest[owner] ?? {}
      return {
        ...rest,
        [owner]: {...kept, removed: [...removed, place.run.number]},
      }
    }
  }
}
