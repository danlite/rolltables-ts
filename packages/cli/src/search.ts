import {input as inputPrompt, search, select} from '@inquirer/prompts'
import {
  type InputInfo,
  type Library,
  type Outcome,
  outlineLines,
  type Question,
  type Range,
  type Values,
} from '@rolltables/core'
import chalk from 'chalk'
import fuzzysort from 'fuzzysort'
import {emitKeypressEvents} from 'node:readline'
import {count, showResult} from './show.ts'

/** What to do next; anything but these two is the address of a step to open. */
type Next = 'again' | 'search' | {open: string}

const OPTIONS = {stopAtChoices: true}

/** Asks something, giving undefined if the person presses Escape or Ctrl-C. */
const ask = async <T>(
  prompt: (context: {signal: AbortSignal}) => Promise<T>,
): Promise<T | undefined> => {
  const controller = new AbortController()
  const onKey = (_: unknown, key?: {name?: string}) => {
    if (key?.name === 'escape') controller.abort()
  }
  process.stdin.on('keypress', onKey)
  try {
    return await prompt({signal: controller.signal})
  } catch (error) {
    if (
      error instanceof Error &&
      ['AbortPromptError', 'ExitPromptError'].includes(error.name)
    )
      return undefined
    throw error
  } finally {
    process.stdin.off('keypress', onKey)
  }
}

const NOT_SET = null

/** Asks for each input, leaving out those the table can fill itself. */
const askInputs = async (known: InputInfo[]): Promise<Values | undefined> => {
  const values: Values = {}
  for (const {name, scale, fallback} of known) {
    const leave = fallback === undefined ? 'Leave it unset' : 'Just roll it'
    const value = await ask(async (context) => {
      if (scale)
        return select<number | null>(
          {
            message: `${name}:`,
            choices: [
              {name: leave, value: NOT_SET},
              ...scale.map((one, index) => ({name: one, value: index + 1})),
            ],
          },
          context,
        )
      const text = await inputPrompt(
        {
          message: `${name}, or nothing to ${leave.toLowerCase()}:`,
          validate: (written) =>
            /^\s*(-?\d+)?\s*$/.test(written) || 'This is a whole number.',
        },
        context,
      )
      return text.trim() === '' ? NOT_SET : Number(text)
    })
    if (value === undefined) return undefined
    if (value !== NOT_SET) values[name] = value
  }
  return values
}

const askRow = ({prompt, rows}: Question): Promise<Range | null | undefined> =>
  ask((context) =>
    select<Range | null>(
      {
        message: prompt ?? 'Which row?',
        choices: [
          {name: 'Just roll it', value: null},
          ...rows.map(({range, text}) => ({
            name: text || `${range.from}-${range.to}`,
            value: range,
          })),
        ],
      },
      context,
    ),
  )

/** Asks for each choice the roll stops at, until it is done. */
const answerQuestions = async (
  library: Library,
  outcome: Outcome,
): Promise<Outcome | undefined> => {
  while (outcome.question) {
    const {saved, question} = outcome
    const {at} = question
    const row = await askRow(question)
    if (row === undefined) return undefined
    outcome = library.edit(
      saved,
      row ? {do: 'pick', at, row} : {do: 'reroll', at},
      OPTIONS,
    )
  }
  return outcome
}

const askNext = ({result}: Outcome): Promise<Next | undefined> => {
  const waiting = outlineLines(result).filter(({kind}) => kind === 'unopened')
  return ask((context) =>
    select<Next>(
      {
        message: 'Next:',
        choices: [
          {name: 'Roll it again', value: 'again'},
          {name: 'Search again', value: 'search'},
          ...waiting.map(({title, address}) => ({
            name: `Open ${title ?? 'a roll'}`,
            value: {open: address},
          })),
        ],
      },
      context,
    ),
  )
}

/** Searches for tables and rolls them until the person leaves. */
export const searchAndRoll = async (library: Library): Promise<void> => {
  emitKeypressEvents(process.stdin)
  const tables = library
    .list()
    .map(({path, title}) => ({path, name: title ? `${path}  ${title}` : path}))
  const broken = new Set(
    library.problems.filter(({minor}) => !minor).map(({path}) => path),
  )
  if (broken.size)
    console.log(
      chalk.dim(
        `${count(broken.size, 'file')} can't be used. Run check to see why.`,
      ),
    )

  let path: string | undefined
  let inputs: Values | undefined
  for (;;) {
    path ??= await ask((context) =>
      search(
        {
          message: 'Look up a table:',
          source: (input) =>
            (input
              ? fuzzysort
                  .go(input, tables, {key: 'name', limit: 50})
                  .map(({obj}) => obj)
              : tables
            ).map(({path, name}) => ({name, value: path, short: path})),
        },
        context,
      ),
    )
    if (path === undefined) return
    // Rolling again keeps the inputs.
    inputs ??= await askInputs(library.describe(path).inputs)
    if (inputs === undefined) return

    let rolled: Outcome | undefined = library.run(path, inputs, OPTIONS)
    let next: Next | undefined
    do {
      if (typeof next === 'object')
        rolled = library.edit(
          rolled.saved,
          {do: 'open', at: next.open},
          OPTIONS,
        )
      rolled = await answerQuestions(library, rolled)
      if (rolled === undefined) return
      console.log(`\n${showResult(rolled.result)}\n`)
      next = await askNext(rolled)
    } while (typeof next === 'object')
    if (next === undefined) return
    if (next === 'search') path = inputs = undefined
  }
}
