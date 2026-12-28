/**
 * `npm run convert`: writes v3 versions of the v2 tables beside them, along
 * with a report, and copies the folders' READMEs across. It can be run again
 * and again; it never touches the v2 tables.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import {dirname, join, relative} from 'node:path'
import {readTableFiles, TABLES} from '@rolltables/cli/files'
import {load} from '@rolltables/core'
import {convert, type Note} from './convert.ts'
import {BY_HAND, OUTPUT, readSettings, REPORT} from './places.ts'

const settings = readSettings()
const converted = convert(readTableFiles(TABLES), settings)
const byHand = existsSync(BY_HAND) ? readTableFiles(BY_HAND) : []
const written = new Map(converted.files.map(({path, text}) => [path, text]))
for (const {path, text} of byHand) {
  if (!written.has(path)) throw new Error(`by-hand/${path} replaces nothing.`)
  written.set(path, text)
}

const pathOf = (file: string) => `/${file.replace(/\.yml$/, '')}`
const handPaths = new Set(byHand.map(({path}) => pathOf(path)))
const kept = (notes: Note[]) => notes.filter(({path}) => !handPaths.has(path))

const {problems} = load([...written].map(([path, text]) => ({path, text})))
const left = [
  ...kept(converted.problems),
  ...problems.map(({path, line, message}) => ({
    path: line ? `${path}:${line}` : path,
    message,
  })),
]

// The folder holds nothing but this tool's output, so it is made afresh.
rmSync(OUTPUT, {recursive: true, force: true})
for (const [path, text] of written) {
  const file = join(OUTPUT, path)
  mkdirSync(dirname(file), {recursive: true})
  writeFileSync(file, text)
}

// The READMEs that name each folder's book or chapter are kept with the v2
// tables, and go wherever a table went.
for (const entry of readdirSync(TABLES, {
  recursive: true,
  withFileTypes: true,
})) {
  if (!entry.isFile() || entry.name !== 'README.md') continue
  const to = join(OUTPUT, relative(TABLES, entry.parentPath), entry.name)
  if (existsSync(dirname(to)))
    copyFileSync(join(entry.parentPath, entry.name), to)
}

const list = (notes: Note[]): string =>
  notes.length
    ? notes.map(({path, message}) => `- \`${path}\`: ${message}`).join('\n')
    : 'None.'

const changed = converted.files.length - converted.unchanged
writeFileSync(
  REPORT,
  `# v3 conversion report

Written by \`npm run convert\` in rolltables-ts. Don't edit it; run it again.

${written.size} tables: ${converted.unchanged} needed no change, ${changed} were converted, and ${byHand.length} of those are replaced by files written by hand.

## Not converted, or with a problem in v3

${list(left)}

## Written by hand

${list(
  byHand.map(({path}) => ({
    path: pathOf(path),
    message:
      settings.byHand[pathOf(path)] ?? 'No reason given in settings.yml.',
  })),
)}

## Different from v2 on purpose

${list([
  ...Object.entries(settings.differences).map(([path, message]) => ({
    path,
    message,
  })),
  ...kept(converted.differences),
])}

## Written out where v2 only implied it

${list(kept(converted.additions))}
`,
)

console.log(
  `${written.size} tables written to ${OUTPUT}\n` +
    `${left.length} left to fix. See ${REPORT}`,
)
process.exitCode = left.length ? 1 : 0
