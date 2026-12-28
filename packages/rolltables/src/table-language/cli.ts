/**
 * PROTOTYPE — checks table language files, and rewrites v3 YAML in it.
 *
 *   npm run table-language -- check <file or folder>...
 *   npm run table-language -- print <file.yml | file.roll>
 *   npm run table-language -- convert <tables folder> <output folder>
 *
 * `convert` works the way the v2 → v3 converter is planned to: it can be run
 * again and again, it writes to a folder of its own and leaves the YAML
 * alone, and what it can't carry over goes in a report, never a guess. A file
 * is only written if reading it back gives exactly the model the YAML gave.
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {Loaded, Problem} from './model'
import {parse} from './parse'
import {Comments, print} from './print'
import {readYaml} from './yaml'

const EXTENSION = '.roll'
const isYaml = (file: string) => /\.ya?ml$/.test(file)

const filesIn = (
  target: string,
  wanted: (file: string) => boolean,
): string[] => {
  if (!fs.statSync(target).isDirectory()) return [target]
  return fs
    .readdirSync(target, {withFileTypes: true})
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const full = path.join(target, entry.name)
      if (entry.isDirectory()) return filesIn(full, wanted)
      return wanted(full) ? [full] : []
    })
}

const describe = (file: string, problem: Problem): string => {
  const place =
    problem.line !== undefined
      ? `${file}:${problem.line}:${problem.column ?? 1}`
      : `${file} (${problem.where ?? 'the top of the file'})`
  return `${place}  ${problem.message}`
}

const load = (file: string): Loaded & {comments?: Comments} => {
  const source = fs.readFileSync(file, 'utf8')
  return isYaml(file) ? readYaml(source) : parse(source)
}

const check = (targets: string[]): number => {
  const files = targets.flatMap((target) =>
    filesIn(target, (file) => file.endsWith(EXTENSION) || isYaml(file)),
  )
  let count = 0
  for (const file of files) {
    for (const problem of load(file).problems) {
      console.log(describe(file, problem))
      count++
    }
  }
  console.log(
    `${files.length} ${files.length === 1 ? 'file' : 'files'} checked, ${count} ${count === 1 ? 'problem' : 'problems'}.`,
  )
  return count ? 1 : 0
}

const convert = (from: string, to: string): number => {
  const files = filesIn(from, isYaml)
  const report: string[] = []
  let written = 0

  for (const file of files) {
    const relative = path.relative(from, file)
    const yaml = readYaml(fs.readFileSync(file, 'utf8'))
    for (const note of yaml.notes) report.push(`${relative}  Note: ${note}`)
    if (!yaml.file || yaml.problems.length) {
      report.push(`${relative}  Not converted: the YAML has problems.`)
      for (const problem of yaml.problems)
        report.push(`  ${describe(relative, problem)}`)
      continue
    }

    const text = print(yaml.file, yaml.comments)
    const back = parse(text)
    if (back.problems.length || !isDeepStrictEqual(back.file, yaml.file)) {
      report.push(
        `${relative}  Not converted: the table language can't say exactly what this file says.`,
      )
      for (const problem of back.problems)
        report.push(`  ${describe('as written', problem)}`)
      continue
    }

    const target = path.join(to, relative.replace(/\.ya?ml$/, EXTENSION))
    fs.mkdirSync(path.dirname(target), {recursive: true})
    fs.writeFileSync(target, text)
    written++
  }

  for (const line of report) console.log(line)
  console.log(
    `${written} of ${files.length} files written to ${to}. Each reads back as the same model as its YAML.`,
  )
  return written === files.length ? 0 : 1
}

const [command, ...rest] = process.argv.slice(2)
if (command === 'check' && rest.length) {
  process.exitCode = check(rest)
} else if (command === 'print' && rest.length === 1) {
  const loaded = load(rest[0])
  for (const problem of loaded.problems)
    console.error(describe(rest[0], problem))
  if (loaded.file) process.stdout.write(print(loaded.file, loaded.comments))
  process.exitCode = loaded.problems.length ? 1 : 0
} else if (command === 'convert' && rest.length === 2) {
  process.exitCode = convert(rest[0], rest[1])
} else {
  console.error(
    [
      'Usage:',
      '  check <file or folder>...            report the problems in .roll and .yml files',
      '  print <file.yml | file.roll>         write one file out in the table language',
      '  convert <tables folder> <output folder>',
      '                                       rewrite every v3 YAML file as .roll, with a report',
    ].join('\n'),
  )
  process.exitCode = 2
}
