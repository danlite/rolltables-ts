import {
  outline,
  type OutlineLine,
  printLine,
  type Problem,
  type Result,
} from '@rolltables/core'
import chalk from 'chalk'

const colour = (line: OutlineLine): string => {
  if (line.kind === 'error') return chalk.red(printLine(line))
  if (line.kind === 'unopened') return chalk.dim(printLine(line))
  return [line.title && chalk.cyan(line.title), line.text]
    .filter(Boolean)
    .join(': ')
}

export const showResult = (result: Result): string => outline(result, colour)

export const showProblem = ({path, line, message}: Problem): string =>
  `${chalk.cyan(line ? `${path}:${line}` : path)} ${message}`

export const count = (number: number, noun: string): string =>
  `${number} ${noun}${number === 1 ? '' : 's'}`
