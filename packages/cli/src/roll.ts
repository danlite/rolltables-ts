import type {Library} from '@rolltables/core'
import chalk from 'chalk'
import fuzzysort from 'fuzzysort'
import {readInputs} from './inputs.ts'
import {showProblem, showResult} from './show.ts'

/** The table a person means: its path, or the closest match. */
export const findTable = (
  library: Library,
  query: string,
): string | undefined => {
  const paths = library.list().map(({path}) => path)
  const exact = `/${query.replace(/^\/|\.ya?ml$/g, '')}`
  return paths.includes(exact)
    ? exact
    : fuzzysort.go(query, paths, {limit: 1})[0]?.target
}

/** Rolls a table once and prints it. Returns the exit code. */
export const rollOnce = (
  library: Library,
  query: string,
  written: Record<string, string>,
): number => {
  const file = query.replace(/^\/|\.ya?ml$/g, '')
  const problems = library.problems.filter(
    ({path, minor}) => !minor && path.replace(/\.ya?ml$/, '') === file,
  )
  if (problems.length) {
    console.error(`${query} can't be rolled:`)
    for (const problem of problems) console.error(showProblem(problem))
    return 1
  }
  const path = findTable(library, query)
  if (!path) {
    console.error(`No table matches "${query}".`)
    return 1
  }
  if (path !== `/${file}`) console.error(chalk.dim(path))
  let inputs
  try {
    inputs = readInputs(written, library.describe(path).inputs)
  } catch (error) {
    console.error((error as Error).message)
    return 2
  }
  const {result} = library.run(path, inputs)
  console.log(showResult(result))
  return result.errors.length ? 1 : 0
}
