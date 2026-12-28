/** What is kept of a roll so that it can be replayed (ADR-0002). */
import type {Range} from './model.ts'
import type {Address} from './result.ts'

/** What was left to chance or to a person at one address. */
export type Recorded = {
  /** Each die's face, in the order they fell, dropped ones included. */
  dice?: number[]
  /** The row a run is held to, because a person picked it or pinned it. */
  row?: Range
  /** The total and column that go with the row. */
  total?: number
  column?: number
  /** A person chose the row. */
  picked?: true
  /** What a person wrote in place of a text. */
  text?: string
  pinned?: true
  /** A person asked for a deferred generate. */
  opened?: true
  /** The numbers of the runs a person added to a generate or took away. */
  added?: number[]
  removed?: number[]
  /**
   * An edit stopped at a question before coming back to this. If it has no
   * place once the roll is finished, that is the edit's doing, so it goes.
   */
  loose?: true
}

/** Plain data, so that a host can keep it however it likes. */
export type Recording = Record<Address, Recorded>

/** Something recorded that the tables no longer have a place for. */
export type RecordedItem = {address: Address; recorded: Recorded}

/** Whether an address is the other one or somewhere beneath it. */
export const isWithin = (address: Address, top: Address): boolean =>
  address === top ||
  address.startsWith(`${top} > `) ||
  address.startsWith(`${top}#`)

export const pinsIn = (recording: Recording): Address[] =>
  Object.keys(recording).filter((address) => recording[address].pinned)

/**
 * Forgets what was rolled and chosen at an address and beneath it, apart from
 * the pins beneath it and what they hold.
 */
export const forget = (recording: Recording, top: Address): Recording => {
  const pins = pinsIn(recording).filter(
    (pin) => pin !== top && isWithin(pin, top),
  )
  return Object.fromEntries(
    Object.entries(recording).filter(
      ([address]) =>
        !isWithin(address, top) || pins.some((pin) => isWithin(address, pin)),
    ),
  )
}
