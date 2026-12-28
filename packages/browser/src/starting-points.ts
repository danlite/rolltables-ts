import type {Listed} from '@rolltables/core'
import {useSyncExternalStore} from 'react'

/** How many tables one has to reach to be worth starting from. */
const ENOUGH = 10

/**
 * Where a person has said otherwise than the rule, by path: `true` makes a
 * table a starting point, and `false` stops it being one.
 */
export type Corrections = Readonly<Record<string, boolean>>

const byRule = ({reaches, rolledBy}: Listed): boolean =>
  rolledBy === 0 && reaches >= ENOUGH

/** Whether a table is worth beginning from, since it rolls many others. */
export const isStartingPoint = (
  listed: Listed,
  corrections: Corrections,
): boolean => corrections[listed.path] ?? byRule(listed)

/** The corrections once a table is made a starting point, or stopped being one. */
export const corrected = (
  corrections: Corrections,
  listed: Listed,
  starting: boolean,
): Corrections => {
  const rest = Object.fromEntries(
    Object.entries(corrections).filter(([path]) => path !== listed.path),
  )
  // What the rule says anyway is not kept, so a change to the rule is followed.
  return starting === byRule(listed) ? rest : {...rest, [listed.path]: starting}
}

/** A value kept in this browser, which every view of it follows. */
const kept = <T>(
  key: string,
  fallback: T,
  isValid: (value: unknown) => boolean,
) => {
  let text: string | null = null
  let value = fallback
  const listeners = new Set<() => void>()
  const read = (): T => {
    const now = localStorage.getItem(key)
    if (now !== text) {
      text = now
      value = fallback
      try {
        const parsed: unknown = now === null ? fallback : JSON.parse(now)
        if (isValid(parsed)) value = parsed as T
      } catch {
        // Whatever else is there is left until something is kept over it.
      }
    }
    return value
  }
  const write = (next: T) => {
    localStorage.setItem(key, JSON.stringify(next))
    for (const changed of listeners) changed()
  }
  const subscribe = (changed: () => void) => {
    listeners.add(changed)
    // Another tab may change it too.
    addEventListener('storage', changed)
    return () => {
      listeners.delete(changed)
      removeEventListener('storage', changed)
    }
  }
  return () => [useSyncExternalStore(subscribe, read), write] as const
}

export const useCorrections = kept<Corrections>(
  'starting-points',
  {},
  (value) =>
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((one) => typeof one === 'boolean'),
)

/** Whether only the starting points are listed. */
export const useOnlyStartingPoints = kept<boolean>(
  'only-starting-points',
  false,
  (value) => typeof value === 'boolean',
)
