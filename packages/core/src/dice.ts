/** Dice formulas: `d6`, `2d6+1`, `d12+d8`, `4d6k3`, `2d10*25`, `max(0,1d10-5)`. */

export type DiceTerm =
  | {
      kind: 'dice'
      sign: 1 | -1
      count: number
      sides: number
      /** How many of the lowest or highest dice are thrown away. */
      drop?: {which: 'lowest' | 'highest'; count: number}
      multiplier: number
    }
  | {kind: 'constant'; value: number}

export type DiceFormula = {
  terms: DiceTerm[]
  /** From `max(0, …)`: a total below this counts as this. */
  minimum?: number
}

const TERM =
  /([+-]?)(?:(\d*)d(\d+)(?:([kd])([hl])?(\d+))?(?:\*(-?\d+))?|(\d+))/y
const MOST_DICE = 1000
const MOST_SIDES = 1000

const parseTerms = (text: string): DiceTerm[] | undefined => {
  const terms: DiceTerm[] = []
  let at = 0
  while (at < text.length) {
    TERM.lastIndex = at
    const match = TERM.exec(text)
    if (!match || (at > 0 && match[1] === '')) return undefined
    at = TERM.lastIndex
    const sign = match[1] === '-' ? -1 : 1
    const [, , count, sides, action, end, amount, multiplier, constant] = match
    if (constant !== undefined) {
      terms.push({kind: 'constant', value: sign * Number(constant)})
      continue
    }
    const term: DiceTerm = {
      kind: 'dice',
      sign,
      count: count === '' ? 1 : Number(count),
      sides: Number(sides),
      multiplier: multiplier === undefined ? 1 : Number(multiplier),
    }
    if (
      term.count < 1 ||
      term.count > MOST_DICE ||
      term.sides < 1 ||
      term.sides > MOST_SIDES
    )
      return undefined
    if (action) {
      const keeping = action === 'k'
      const named = end ?? (keeping ? 'h' : 'l')
      const dropped = keeping
        ? Math.max(0, term.count - Number(amount))
        : Number(amount)
      if (dropped >= term.count) return undefined
      if (dropped > 0)
        term.drop = {
          // Keeping the highest drops the lowest, and the other way round.
          which: (named === 'h') === keeping ? 'lowest' : 'highest',
          count: dropped,
        }
    }
    terms.push(term)
  }
  return terms.some((term) => term.kind === 'dice') ? terms : undefined
}

/** Undefined when the text isn't dice; a number on its own is not. */
export const parseDice = (text: string): DiceFormula | undefined => {
  const compact = text.replace(/\s+/g, '').toLowerCase()
  const limited = compact.match(/^max\((?:(-?\d+),(.+)|(.+),(-?\d+))\)$/)
  const terms = parseTerms(limited ? (limited[2] ?? limited[3]) : compact)
  if (!terms) return undefined
  return limited ? {terms, minimum: Number(limited[1] ?? limited[4])} : {terms}
}

export const isDice = (text: string): boolean => parseDice(text) !== undefined

/** One group of like dice, such as the `4d6` in `4d6k3+2`. */
export type DiceGroup = {
  sides: number
  /** Each die's face; dropped ones don't count towards the total. */
  rolls: {value: number; dropped?: true}[]
  /** What the group's sum is multiplied by; negative when it is subtracted. */
  multiplier: number
}

export type RolledDice = {formula: string; groups: DiceGroup[]; total: number}

/** Rolls one die: a whole number from 1 to `sides`. */
export type Die = (sides: number) => number

const rollTerm = (term: DiceTerm & {kind: 'dice'}, die: Die): DiceGroup => {
  const rolls: DiceGroup['rolls'] = Array.from({length: term.count}, () => ({
    value: die(term.sides),
  }))
  if (term.drop) {
    const inOrder = [...rolls].sort((a, b) => a.value - b.value)
    if (term.drop.which === 'highest') inOrder.reverse()
    for (const roll of inOrder.slice(0, term.drop.count)) roll.dropped = true
  }
  return {sides: term.sides, rolls, multiplier: term.sign * term.multiplier}
}

export const rollDice = (written: string, die: Die): RolledDice => {
  const formula = parseDice(written)
  if (!formula) throw new Error(`"${written}" is not dice.`)
  const groups: DiceGroup[] = []
  let total = 0
  for (const term of formula.terms) {
    if (term.kind === 'constant') {
      total += term.value
      continue
    }
    const group = rollTerm(term, die)
    groups.push(group)
    const sum = group.rolls.reduce(
      (so, {value, dropped}) => so + (dropped ? 0 : value),
      0,
    )
    total += sum * group.multiplier
  }
  if (formula.minimum !== undefined) total = Math.max(total, formula.minimum)
  return {formula: written, groups, total}
}

/** Every face that fell, in order, from which the dice can be rolled again. */
export const facesOf = ({groups}: RolledDice): number[] =>
  groups.flatMap(({rolls}) => rolls.map(({value}) => value))

/** The dice as they fell before, unless the formula no longer suits them. */
export const rollAgain = (
  written: string,
  faces: number[],
): RolledDice | undefined => {
  let at = 0
  let fits = true
  const dice = rollDice(written, (sides) => {
    const face = faces[at++]
    if (!(face >= 1 && face <= sides)) fits = false
    return face
  })
  return fits && at === faces.length ? dice : undefined
}

/** Every total the dice can give. */
export const possibleTotals = (written: string): Set<number> => {
  const formula = parseDice(written)
  if (!formula) return new Set()
  let totals = new Set([0])
  for (const term of formula.terms) {
    const adds: number[] = []
    if (term.kind === 'constant') adds.push(term.value)
    else {
      const counted = term.count - (term.drop?.count ?? 0)
      for (let sum = counted; sum <= counted * term.sides; sum++)
        adds.push(sum * term.sign * term.multiplier)
    }
    totals = new Set([...totals].flatMap((sum) => adds.map((add) => sum + add)))
  }
  const {minimum} = formula
  return minimum === undefined
    ? totals
    : new Set([...totals].map((total) => Math.max(total, minimum)))
}
