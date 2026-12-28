import {load} from '@rolltables/core'
import {parseArgs, USAGE} from './args.ts'
import {readTableFiles, TABLES} from './files.ts'
import {rollOnce} from './roll.ts'
import {searchAndRoll} from './search.ts'
import {count, showProblem} from './show.ts'

const main = async (argv: string[]): Promise<number> => {
  let args
  try {
    args = parseArgs(argv)
  } catch (error) {
    console.error(`${(error as Error).message}\n\n${USAGE}`)
    return 2
  }
  if (args.command !== 'roll' && args.command !== 'check') {
    console.error(USAGE)
    return 2
  }

  const files = readTableFiles(args.root ?? TABLES)
  const library = load(files)
  if (args.command === 'check') {
    for (const problem of library.problems) console.log(showProblem(problem))
    const found = library.problems.length
    console.log(
      `${count(files.length, 'file')}, ${found ? count(found, 'problem') : 'no problems'}.`,
    )
    return found ? 1 : 0
  }
  if (args.table !== undefined)
    return rollOnce(library, args.table, args.inputs)
  await searchAndRoll(library)
  return 0
}

process.exitCode = await main(process.argv.slice(2))
