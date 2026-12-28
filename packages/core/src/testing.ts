/** Helpers for the tests: made-up tables, and dice that fall as told. */
import {type Library, load, outline, type Outcome} from './index.ts'

export const library = (tables: Record<string, string>): Library => {
  const loaded = load(
    Object.entries(tables).map(([path, text]) => ({path: `${path}.yml`, text})),
  )
  const serious = loaded.problems.filter(({minor}) => !minor)
  if (serious.length)
    throw new Error(
      serious.map(({path, message}) => `${path}: ${message}`).join('\n'),
    )
  return loaded
}

/** Dice that show these faces in turn, and fail when more are rolled. */
export const falling = (...faces: number[]) => {
  const left = [...faces]
  const die = (sides: number): number => {
    const face = left.shift()
    if (face === undefined) throw new Error(`Another d${sides} was rolled.`)
    if (face > sides) throw new Error(`A d${sides} can't show ${face}.`)
    return face
  }
  return Object.assign(die, {left})
}

/** Rolls the table `t` and returns its outline, checking every die is used. */
export const rolled = (
  tables: Record<string, string>,
  faces: number[] = [],
  inputs: Record<string, number> = {},
): string => shown(rollT(tables, faces, inputs))

export const rollT = (
  tables: Record<string, string>,
  faces: number[] = [],
  inputs: Record<string, number> = {},
): Outcome => {
  const dice = falling(...faces)
  const outcome = library(tables).run('t', inputs, {dice})
  if (dice.left.length)
    throw new Error(`These dice were never rolled: ${dice.left.join(', ')}`)
  return outcome
}

export const shown = ({result}: Outcome): string => outline(result)
