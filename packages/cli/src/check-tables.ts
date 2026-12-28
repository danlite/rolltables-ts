/**
 * `npm run check:tables`: loads the real tables, rolls every row of each, and
 * reports whatever goes wrong. It is apart from the tests because the tables
 * are private and this repo is not.
 */
import {
  type Library,
  load,
  outlineLines,
  type SourceFile,
} from '@rolltables/core'
import {parseArgs} from './args.ts'
import {readTableFiles, TABLES} from './files.ts'
import {count, showProblem} from './show.ts'

/** Rolls enough to land on each row, by way of a bundle that asks for it. */
const rowRolls = (library: Library): {files: SourceFile[]; of: string[]} => {
  const of: string[] = []
  const rolls: SourceFile[] = []
  const add = (path: string, roll: object) => {
    rolls.push({
      path: `check-tables/${of.length}.yml`,
      text: JSON.stringify({do: [{roll: path, ...roll}]}),
    })
    of.push(path)
  }
  for (const {path} of library.list()) {
    const {inputs, columns, rows} = library.describe(path)
    // A table that relies on its caller for a value is given the lowest.
    const needed = Object.fromEntries(
      inputs
        .filter(({fallback}) => fallback === undefined)
        .map(({name}) => [name, 1]),
    )
    if (!rows) add(path, {with: needed})
    for (const {ranges} of rows ?? [])
      ranges.forEach((range, column) => {
        if (!range) return
        const picked = columns && {[columns.input]: column + 1}
        add(path, {total: range.from, with: {...needed, ...picked}})
      })
  }
  return {files: rolls, of}
}

const args = parseArgs(process.argv.slice(2))
const files = readTableFiles(args.root ?? TABLES)
const tables = load(files)
const {problems} = tables
const rolls = rowRolls(tables)
const library = load([...files, ...rolls.files])
for (const problem of problems) console.log(showProblem(problem))

const failed = new Set<string>()
rolls.of.forEach((path, index) => {
  const {result} = library.run(`check-tables/${index}`)
  for (const {kind, text} of outlineLines(result))
    if (kind === 'error') failed.add(`${path}: ${text}`)
})
for (const failure of failed) console.log(failure)

console.log(
  `${count(files.length, 'file')}, ${count(rolls.of.length, 'row')} rolled, ` +
    `${count(problems.length, 'problem')}, ${count(failed.size, 'kind')} of error.`,
)
process.exitCode = problems.length || failed.size ? 1 : 0
