/**
 * Works out how named values move in v2, where they pass from step to step
 * without being asked, so that the v3 tables can say so.
 */
import {posix} from 'node:path'

export type V2Link = {
  path: string
  title?: string
  store?: Record<string, string>
  dimension?: number | string
  [option: string]: unknown
}

export type V2Table = {
  title?: string
  dice?: string
  rows: unknown[]
  dimensions?: string[]
  extraResults?: string
  inputs?: Record<string, V2Link>
}

export type V2Bundle = {title?: string; tables: V2Link[]; extraResults?: string}

export type V2File = V2Table | V2Bundle

export const isTable = (value: unknown): value is V2Table =>
  typeof value === 'object' && value !== null && 'rows' in value

export const isLink = (value: unknown): value is V2Link =>
  typeof value === 'object' && value !== null && 'path' in value

/** Where a v2 link leads. It may have no `/` when it starts at the root. */
export const followV2 = (from: string, link: string): string =>
  link.startsWith('$/')
    ? posix.join(from, link.slice(2))
    : link.startsWith('.')
      ? posix.join(posix.dirname(from), link)
      : posix.join('/', link)

export const PLACEHOLDER = /\[\[@(\w+):([^[\]]+)\]\]/g

export const keysIn = (text: string): string[] =>
  [...text.matchAll(PLACEHOLDER)].map(([, key]) => key)

export type RowGroup = {text: string; links: V2Link[]; inline: V2Table[]}

/** A table's rows, each with the links and inline tables listed after it. */
export const groupRows = (rows: unknown[]): RowGroup[] => {
  const groups: RowGroup[] = []
  for (const item of rows) {
    if (typeof item === 'string') {
      groups.push({text: item, links: [], inline: []})
    } else if (isLink(item)) {
      groups.at(-1)?.links.push(item)
    } else if (isTable(item)) {
      groups.at(-1)?.inline.push(item)
    } else {
      const {text, meta} = item as {text: string; meta?: V2Link[]}
      groups.push({text, links: meta ?? [], inline: []})
    }
  }
  return groups
}

/** What a table rolls: one of its rows, evenly, when it names no dice. */
export const diceOf = ({dice, rows}: V2Table): string =>
  dice && dice !== '#' ? dice : `d${groupRows(rows).length}`

/** The options that read a value, and what v2 uses when there is none. */
const READERS = [
  'rollCount',
  'modifier',
  'total',
  'ignore',
  'dimension',
] as const

export type Needs = {
  /** Keys written in a file's rows that something reads. */
  stored: Map<string, Set<string>>
  /** What each step of a bundle has to export, new name first. */
  exports: Map<V2Link, Map<string, string>>
  /** Values a file expects from its caller, and the fallback v2 implies. */
  inputs: Map<string, Map<string, number | string>>
  problems: {path: string; message: string}[]
}

const into = <K, V>(map: Map<K, V>, key: K, make: () => V): V => {
  if (!map.has(key)) map.set(key, make())
  return map.get(key)!
}

const readsOf = (link: V2Link) =>
  READERS.flatMap((option) => {
    const names = [link[option]].flat()
    return names.flatMap((name) =>
      typeof name === 'string' && /^[a-z_]/i.test(name) ? [{option, name}] : [],
    )
  })

export const findNeeds = (files: Map<string, V2File>): Needs => {
  const needs: Needs = {
    stored: new Map(),
    exports: new Map(),
    inputs: new Map(),
    problems: [],
  }
  const store = (path: string, key: string) =>
    into(needs.stored, path, () => new Set()).add(key)

  /** The caller has to give this value, or v2's default is used. */
  const expect = (path: string, link: V2Link, option: string, name: string) => {
    const target = files.get(followV2(path, link.path))
    if (option === 'dimension' || option === 'ignore') {
      const names = isTable(target) ? (target.dimensions ?? []) : []
      const isColumn = names.some(
        (one) => one.toLowerCase() === name.toLowerCase(),
      )
      if (option === 'ignore' || !isColumn)
        needs.problems.push({
          path,
          message: `${option} reads ${name}, which nothing here sets.`,
        })
      return
    }
    const dice = isTable(target) ? diceOf(target) : ''
    const fallback = {rollCount: 1, modifier: 0, total: dice}[option] ?? 0
    const known = into(needs.inputs, path, () => new Map())
    if (known.has(name) && known.get(name) !== fallback)
      needs.problems.push({
        path,
        message: `${name} has two defaults in v2: ${known.get(name)} and ${fallback}.`,
      })
    known.set(name, fallback)
  }

  const table = (path: string, value: V2Table): void => {
    for (const {text, links, inline} of groupRows(value.rows)) {
      const keys = keysIn(text)
      for (const link of links)
        for (const {option, name} of readsOf(link))
          if (keys.includes(name)) store(path, name)
          else expect(path, link, option, name)
      for (const inner of inline) table(path, inner)
    }
  }
  for (const [path, file] of files) if (isTable(file)) table(path, file)

  const writes = (path: string, key: string): boolean => {
    const file = files.get(path)
    return (
      isTable(file) &&
      groupRows(file.rows).some(({text}) => keysIn(text).includes(key))
    )
  }
  /** Whether a bundle has it from one of its steps, which v2 passed on. */
  const writesWithin = (path: string, key: string): boolean => {
    const file = files.get(path)
    return (
      file !== undefined &&
      !isTable(file) &&
      file.tables.some((step) => {
        const target = followV2(path, step.path)
        return (
          step.store?.[key] !== undefined ||
          writes(target, key) ||
          writesWithin(target, key)
        )
      })
    )
  }
  const exports = (
    step: V2Link,
    target: string,
    name: string,
    from: string,
  ) => {
    into(needs.exports, step, () => new Map()).set(name, from)
    if (from === '$roll') return
    store(target, from)
    if (!writes(target, from))
      needs.problems.push({
        path: target,
        message: `A bundle takes ${from} from here, but no row writes it.`,
      })
  }

  const bundles = [...files].flatMap(([path, file]) =>
    isTable(file) ? [] : [{path, steps: file.tables}],
  )
  for (const {path, steps} of bundles)
    steps.forEach((step, index) => {
      const target = followV2(path, step.path)
      for (const [name, from] of Object.entries(step.store ?? {}))
        exports(step, target, name, from.replace(/^@/, ''))
      for (const {option, name} of readsOf(step)) {
        const before = steps.slice(0, index)
        const givers = before.filter((one) =>
          writes(followV2(path, one.path), name),
        )
        for (const giver of givers)
          exports(giver, followV2(path, giver.path), name, name)
        if (givers.length || before.some((one) => one.store?.[name])) continue
        const nested = before.find((one) =>
          writesWithin(followV2(path, one.path), name),
        )
        if (nested)
          needs.problems.push({
            path,
            message: `${name} comes from somewhere within ${nested.path}, which has to export it.`,
          })
        else expect(path, step, option, name)
      }
    })

  // A value that some file expects from its caller has to be written there.
  const expected = new Set(
    [...needs.inputs.values()].flatMap((m) => [...m.keys()]),
  )
  for (const [path, file] of files)
    if (isTable(file))
      for (const {text, links} of groupRows(file.rows))
        for (const key of keysIn(text))
          if (links.length && expected.has(key)) store(path, key)
  return needs
}
