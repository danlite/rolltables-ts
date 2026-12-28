import {search, select} from '@inquirer/prompts'
import type {Library} from '@rolltables/core'
import chalk from 'chalk'
import fuzzysort from 'fuzzysort'
import {emitKeypressEvents} from 'node:readline'
import {count, showResult} from './show.ts'

type Next = 'again' | 'search'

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
    console.log(`\n${showResult(library.run(path).result)}\n`)

    const next = await ask((context) =>
      select<Next>(
        {
          message: 'Next:',
          choices: [
            {name: 'Roll it again', value: 'again'},
            {name: 'Search again', value: 'search'},
          ],
        },
        context,
      ),
    )
    if (next === undefined) return
    if (next === 'search') path = undefined
  }
}
