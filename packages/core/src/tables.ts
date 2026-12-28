/**
 * Every table file read and checked against the others: where links lead,
 * which scales a rollable's values use, and what is wrong.
 */
import type {
  Command,
  GenerateOptions,
  Range,
  Rollable,
  Slot,
  TableFile,
  Target,
  Value,
} from './model.ts'
import {checkCoverage} from './coverage.ts'
import {isReadableName, printText} from './notation.ts'
import {type ReadFile, readFile, wrongColumnCount} from './read.ts'

export type SourceFile = {path: string; text: string}

export type Problem = {
  /** The file, as the host named it. */
  path: string
  message: string
  /** The place in the file, such as `rows[2].do[0]`. */
  where?: string
  /** Counted from 1. */
  line?: number
  /** The table can be rolled all the same. */
  minor?: true
}

/** What a rollable's names mean, wherever it was written. */
export type Scope = {
  /** The path of the file, which links inside it are relative to. */
  path: string
  /** The names of each value that has a scale, columns included. */
  scales: ReadonlyMap<string, string[]>
  /** The columns' names, for a table that has them. */
  columns?: {input: string; names: string[]}
}

export type Links = {
  /** How many other rollables are beneath it, at any depth. */
  reaches: number
  /** How many other rollables roll it themselves. */
  rolledBy: number
}

export type Tables = {
  problems: Problem[]
  /** Every rollable that can be rolled, by path. */
  rollables: ReadonlyMap<string, Rollable>
  /** How each rollable is linked to the others, by path. */
  links: ReadonlyMap<string, Links>
  scopeOf(rollable: Rollable): Scope
}

/** `dmg/weather.yml` is rolled as `/dmg/weather`. */
export const pathOfFile = (file: string): string =>
  resolvePath('/', file.replace(/\.ya?ml$/, ''))

const resolvePath = (folder: string, path: string): string => {
  const parts: string[] = []
  for (const part of `${folder}/${path}`.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return `/${parts.join('/')}`
}

/** Where a link written in the file at `from` leads. */
export const followLink = (from: string, link: string): string => {
  if (link.startsWith('/')) return resolvePath('/', link)
  if (link.startsWith('$/')) return resolvePath(from, link.slice(2))
  return resolvePath(from.slice(0, from.lastIndexOf('/')), link)
}

/** The inputs a rollable takes, including the one that picks its column. */
export const inputsOf = (rollable: Rollable): string[] => {
  const inputs = rollable.inputs ?? []
  const column = rollable.kind === 'table' ? rollable.columns?.input : undefined
  return column === undefined || inputs.includes(column)
    ? inputs
    : [...inputs, column]
}

type Link = {target: Target} & GenerateOptions

/** The links and commands written directly in a rollable, not in inline ones. */
const contentsOf = (
  rollable: Rollable,
): {commands: Command[]; slots: Slot[]} => ({
  commands: [
    ...(rollable.fallbacks ?? []),
    ...(rollable.body ?? []),
    ...(rollable.kind === 'table'
      ? rollable.rows.flatMap((row) => row.body)
      : []),
  ],
  slots: rollable.kind === 'table' ? (rollable.slots ?? []) : [],
})

export const readTables = (sources: SourceFile[]): Tables => {
  const files = new Map<string, {source: string; read: ReadFile}>()
  const problems: Problem[] = []
  const broken = new Set<string>()

  for (const {path: source, text} of sources) {
    const path = pathOfFile(source)
    const other = files.get(path)
    if (other) {
      problems.push({
        path: source,
        message: `Has the same path as ${other.source}, which is used instead.`,
      })
      continue
    }
    files.set(path, {source, read: readFile(text)})
  }
  for (const [path, {source, read}] of files) {
    if (read.problems.some(({minor}) => !minor)) broken.add(path)
    for (const problem of read.problems)
      problems.push({path: source, ...problem})
  }

  const fileAt = (path: string): TableFile | undefined =>
    files.get(path)?.read.file

  const scopes = new Map<Rollable, Scope>()

  for (const [path, {source, read}] of files) {
    const {file, places, lineOf} = read
    if (!file || file.kind === 'scale') continue
    const report = (where: string, message: string) => {
      broken.add(path)
      problems.push({path: source, message, where, line: lineOf(where)})
    }

    const scaleAt = (link: string, where: string): string[] | undefined => {
      const target = followLink(path, link)
      const scale = fileAt(target)
      if (scale?.kind === 'scale' && !broken.has(target)) return scale.names
      report(
        where,
        !files.has(target)
          ? `There is no scale at ${link}.`
          : scale && scale.kind !== 'scale'
            ? `${link} is a ${scale.kind}, not a scale.`
            : `The scale at ${link} has problems of its own.`,
      )
      return undefined
    }

    const enter = (rollable: Rollable, outer: Scope['scales']): void => {
      const where = places.get(rollable) ?? ''
      const at = (key: string) => (where === '' ? key : `${where}.${key}`)
      const scales = new Map(outer)
      for (const {name, path: link} of rollable.scales ?? []) {
        const names = scaleAt(link, `${at('scales')}.${name}`)
        if (names) scales.set(name, names)
      }
      const scope: Scope = {path, scales}

      if (rollable.kind === 'table' && rollable.columns) {
        const {columns} = rollable
        const names =
          'names' in columns
            ? columns.names
            : scaleAt(columns.scale, `${at('columns')}.${columns.input}`)
        if (names) {
          scope.columns = {input: columns.input, names}
          scales.set(columns.input, names)
          if ('scale' in columns)
            for (const row of rollable.rows)
              if (row.ranges && row.ranges.length !== names.length)
                report(
                  places.get(row) ?? where,
                  wrongColumnCount(row.ranges.length, names.length),
                )
        }
      }
      scopes.set(rollable, scope)

      const {commands, slots} = contentsOf(rollable)
      for (const link of [...commands, ...slots])
        if ('target' in link && 'inline' in link.target)
          enter(link.target.inline, scales)
    }
    enter(file, new Map())
  }

  /** Rollables that something rolls with a modifier, total or other dice. */
  const adjusted = new Set<Rollable>()

  /** The paths each file rolls itself, its inline rollables' among them. */
  const targets = new Map<string, Set<string>>()

  /** Every name that something could have given a value. */
  const known = new Set(
    [...scopes.keys()].flatMap((rollable) => [
      ...inputsOf(rollable),
      ...(rollable.kind === 'table' && rollable.stores !== undefined
        ? [rollable.stores]
        : []),
      ...[
        ...contentsOf(rollable).commands,
        ...(rollable.fallbacks ?? []),
      ].flatMap(namesSet),
    ]),
  )

  // Everything has a scope now, so links can be checked against their targets.
  for (const [rollable, scope] of scopes) {
    const {source, read} = files.get(scope.path)!
    const report = (node: object, message: string, key?: string) => {
      const place = read.places.get(node) ?? ''
      const where = [place, key].filter(Boolean).join('.')
      broken.add(scope.path)
      problems.push({path: source, message, where, line: read.lineOf(where)})
    }

    const checkValue = (
      node: object,
      value: Value | undefined,
      name?: string,
      scale?: string[],
    ) => {
      if (value?.kind !== 'name' || scale?.includes(value.name)) return
      const isValue = isReadableName(value.name)
      const isUnknown =
        scale && !value.name.startsWith('$') && !known.has(value.name)
      if (!isValue || isUnknown)
        report(
          node,
          scale
            ? `"${value.name}" isn't in the scale of ${name}, which has ${scale.join(', ')}.`
            : `"${value.name}" can't be a stored value's name${name ? `, and ${name} has no scale to look it up in` : ''}.`,
        )
    }

    const checkLink = (link: Link, isSlot: boolean) => {
      for (const key of ['rollCount', 'modifier', 'total'] as const)
        checkValue(link, link[key])

      let target: TableFile | undefined
      let leadsTo: string | undefined
      if ('inline' in link.target) {
        target = link.target.inline
      } else {
        const {path} = link.target
        leadsTo = followLink(scope.path, path)
        if (!files.has(leadsTo)) {
          report(link, `${path} leads nowhere: there is no ${leadsTo}.`)
          return
        }
        target = fileAt(leadsTo)
      }
      // A target too broken to read is reported on its own file.
      if (!target) return
      if (target.kind === 'scale') {
        report(link, "This leads to a scale, which can't be rolled.")
        return
      }
      if (leadsTo !== undefined && leadsTo !== scope.path) {
        if (!targets.has(scope.path)) targets.set(scope.path, new Set())
        targets.get(scope.path)!.add(leadsTo)
      }
      if (link.modifier || link.total || link.dice) adjusted.add(target)
      if (target.kind === 'bundle') {
        const tableOnly = (
          ['dice', 'total', 'modifier', 'ignore', 'unique'] as const
        ).filter((key) => link[key] !== undefined)
        if (isSlot)
          report(link, 'A slot is filled from a table, never a bundle.')
        else if (tableOnly.length)
          report(
            link,
            `This rolls a bundle, which has no dice, so ${tableOnly.join(', ')} can't apply.`,
          )
      }
      const inputs = inputsOf(target)
      for (const {name, value} of link.with ?? []) {
        if (!inputs.includes(name))
          report(
            link,
            `with sets ${name}, but its target ${inputs.length ? `only takes ${inputs.join(', ')}` : 'takes no inputs'}.`,
          )
        else checkValue(link, value, name, scopes.get(target)?.scales.get(name))
      }
    }

    const {commands, slots} = contentsOf(rollable)
    for (const command of commands) {
      if (command.type === 'generate') checkLink(command, false)
      if (command.type === 'store')
        for (const {name, value} of command.values)
          checkValue(command, value, name, scope.scales.get(name))
    }
    for (const slot of slots) checkLink(slot, true)

    const inputs = inputsOf(rollable)
    for (const fallback of rollable.fallbacks ?? []) {
      for (const name of namesSet(fallback))
        if (!inputs.includes(name))
          report(fallback, `This fallback fills ${name}, which isn't an input.`)
    }

    if (rollable.kind === 'table' && rollable.stores !== undefined) {
      const {stores} = rollable
      const names = scope.scales.get(stores)
      if (!names) {
        // A scale that couldn't be read is reported already.
        if (!rollable.scales?.some(({name}) => name === stores))
          report(
            rollable,
            `stores names ${stores}, which has no scale here.`,
            'stores',
          )
      } else
        for (const row of rollable.rows) {
          const text = rowText(row.body)
          if (!names.includes(text))
            report(
              row,
              `"${text}" isn't in the scale of ${stores}, which has ${names.join(', ')}.`,
            )
        }
    }
  }

  for (const [rollable, {path, columns}] of scopes) {
    if (rollable.kind !== 'table' || broken.has(path)) continue
    const {source, read} = files.get(path)!
    for (const {row, message} of checkCoverage(
      rollable,
      columns?.names,
      adjusted.has(rollable),
    )) {
      const where = read.places.get(row ?? rollable) ?? ''
      const line = read.lineOf(where)
      problems.push({path: source, message, where, line, minor: true})
    }
  }

  const rollables = new Map<string, Rollable>()
  for (const [path, {read}] of files)
    if (read.file && read.file.kind !== 'scale' && !broken.has(path))
      rollables.set(path, read.file)

  return {
    problems,
    rollables,
    links: linksAmong(rollables, targets),
    scopeOf: (rollable) => {
      const scope = scopes.get(rollable)
      if (!scope) throw new Error('This rollable is not in these tables.')
      return scope
    },
  }
}

/** Counts links among the rollables that can be rolled, leaving out the rest. */
const linksAmong = (
  rollables: ReadonlyMap<string, Rollable>,
  targets: ReadonlyMap<string, ReadonlySet<string>>,
): Map<string, Links> => {
  const links = new Map<string, Links>()
  for (const path of rollables.keys())
    links.set(path, {reaches: 0, rolledBy: 0})
  const rolledFrom = (path: string): string[] =>
    [...(targets.get(path) ?? [])].filter((target) => rollables.has(target))

  for (const [path, own] of links) {
    // Tables may roll each other in a ring, so each is visited once.
    const beneath = new Set<string>()
    const waiting = rolledFrom(path)
    for (let target; (target = waiting.pop()) !== undefined;) {
      if (target === path || beneath.has(target)) continue
      beneath.add(target)
      waiting.push(...rolledFrom(target))
    }
    own.reaches = beneath.size
    for (const target of rolledFrom(path)) links.get(target)!.rolledBy++
  }
  return links
}

/** The names that a command gives values to. */
export const namesSet = (command: Command): string[] =>
  command.type === 'store'
    ? command.values.map(({name}) => name)
    : command.type === 'generate'
      ? (command.export ?? []).map(({name}) => name)
      : []

/** A row's text as written, which may be the first text its body shows. */
export const rowText = (body: Command[]): string => {
  const text = body.find((command) => command.type === 'text')
  return text ? printText(text.parts) : ''
}

/** A row's ranges, or its place in the list when it has none written. */
export const rangesOf = (
  row: {ranges?: (Range | null)[]},
  index: number,
): (Range | null)[] => row.ranges ?? [{from: index + 1, to: index + 1}]
