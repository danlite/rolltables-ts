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
    if (term.count < 1 || term.count > MOST_DICE || term.sides < 1)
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
