import type {InputInfo, Values} from '@rolltables/core'

/** Turns inputs as written, `Hot` or `3`, into numbers. */
export const readInputs = (
  written: Record<string, string>,
  known: InputInfo[],
): Values =>
  Object.fromEntries(
    Object.entries(written).map(([name, text]) => {
      const input = known.find((one) => one.name === name)
      if (!input)
        throw new Error(
          known.length
            ? `There is no input ${name}. This takes ${known.map((one) => one.name).join(', ')}.`
            : `There is no input ${name}. This takes none.`,
        )
      return [name, readInput(text, input)]
    }),
  )

const readInput = (text: string, {name, scale}: InputInfo): number => {
  const position = scale?.findIndex(
    (one) => one.toLowerCase() === text.trim().toLowerCase(),
  )
  if (position !== undefined && position !== -1) return position + 1
  if (/^-?\d+$/.test(text.trim())) return Number(text)
  throw new Error(
    `${name} can't be "${text}". It is ${scale ? `one of ${scale.join(', ')}` : 'a whole number'}.`,
  )
}
