import {select} from '@inquirer/prompts'
import chalk from 'chalk'
import * as fs from 'fs'
import {basename, dirname, extname, resolve} from 'path'
import * as YAML from 'yaml'
import {formatDice} from './dice'
import {nearMisses, RollableNotFoundError} from './errors'
import {
  getDimensionIdentifiers,
  prepareMultiDimensionalTable,
  prepareTable,
} from './prepare'
import {RegisteredBundle, TableBundle} from './RegisteredBundle'
import {RegisteredTable, Table} from './RegisteredTable'
import {MultiDimensionalTable, TableRef} from './types'

const DEBUG = false
const TABLE_ROOT = resolve('../../../rolltables-private/tables')
const YAML_EXT = '.yml'

interface Registered {
  identifier: string
}

type Registry = {[key: string]: RegisteredRollable}

export type RegisteredMultiDimensionalTable = MultiDimensionalTable & Registered
export type RegisteredRollable = RegisteredTable | RegisteredBundle

export const isBundle = (
  obj: RegisteredRollable | null,
): obj is RegisteredBundle => {
  return obj !== null && 'tables' in obj && obj.tables !== undefined
}

export const isTable = (
  obj: RegisteredRollable | null,
): obj is RegisteredTable => {
  return (
    obj !== null &&
    'rows' in obj &&
    obj.rows !== undefined &&
    !('dimensions' in obj)
  )
}

export const isMultiDimensionalTable = (
  obj: RegisteredRollable | RegisteredMultiDimensionalTable | null,
): obj is RegisteredMultiDimensionalTable => {
  return (
    obj !== null &&
    'rows' in obj &&
    obj.rows !== undefined &&
    'dimensions' in obj
  )
}

const registry: {[path: string]: RegisteredRollable} = {}

// A multi-dimensional table registers one RegisteredTable per dimension, under
// `<root>/<dimension identifier>`. Its root path holds no rollable of its own, so
// it is indexed here instead: a ref to the root resolves to one of the dimensions.
interface DimensionedTable {
  identifier: string
  title: string
  dimensions: string[]
  dimensionIdentifiers: string[]
  selectableDimension?: boolean
  selectableDimensionPrompt?: string
}

const dimensionedTables: {[path: string]: DimensionedTable} = {}

const resolveDimensionIndex = async (
  dimensioned: DimensionedTable,
  dimension?: number | string,
): Promise<number> => {
  const {dimensions, dimensionIdentifiers, identifier} = dimensioned

  if (dimension !== undefined) {
    if (typeof dimension === 'number') {
      if (dimension < 1 || dimension > dimensions.length) {
        throw new Error(
          `dimension ${dimension} out of range on ${identifier} ` +
            `(1-${dimensions.length}: ${dimensions.join(', ')})`,
        )
      }
      return dimension - 1
    }

    const needle = dimension.toLowerCase()
    const index = dimensions.findIndex((d) => d.toLowerCase() === needle)
    if (index >= 0) {
      return index
    }
    const byIdentifier = dimensionIdentifiers.indexOf(needle)
    if (byIdentifier >= 0) {
      return byIdentifier
    }
    throw new Error(
      `no dimension "${dimension}" on ${identifier} ` +
        `(have ${dimensions.join(', ')})`,
    )
  }

  if (dimensioned.selectableDimension && process.env.ROLLTABLE_CLI) {
    const selected = await select<number | null>({
      message:
        dimensioned.selectableDimensionPrompt ?? `${dimensioned.title}:`,
      choices: [
        {name: 'RANDOM', value: null},
        ...dimensions.map((d, i) => ({name: d, short: d, value: i})),
      ],
      default: null,
    })
    if (selected !== null) {
      return selected
    }
  }

  return Math.floor(Math.random() * dimensions.length)
}

// A multi-dimensional table is registered as one rollable per dimension, under
// `<root>/<dimension>`. That extra segment is an artifact of the split: the YAML
// author only ever sees the file. So a relative ref written on a dimension row
// resolves against the file's own identifier, not the synthesized one.
const authoringIdentifier = (identifier: string): string => {
  const root = dirname(identifier)
  const dimensioned = dimensionedTables[root]
  if (dimensioned?.dimensionIdentifiers.includes(basename(identifier))) {
    return root
  }
  return identifier
}

const getDimensionOfTable = async (
  dimensioned: DimensionedTable,
  dimension?: number | string,
): Promise<RegisteredRollable> => {
  const index = await resolveDimensionIndex(dimensioned, dimension)
  const identifier =
    dimensioned.identifier + '/' + dimensioned.dimensionIdentifiers[index]
  const rollable = registry[identifier]
  if (!rollable) {
    throw new Error(`dimension ${identifier} is not registered`)
  }
  return rollable
}

export const showRegistry = (): void => {
  console.log(
    Object.values(registry)
      .map((rollable) =>
        YAML.stringify({
          identifier: rollable.identifier,
          title: rollable.title,
          dice: isTable(rollable) ? formatDice(rollable.dice) : undefined,
        }),
      )
      .join('\n'),
  )
}

export const getRegistry = (): Registry => registry
export const getRegistryKeys = (): string[] => [
  ...Object.keys(registry),
  ...Object.keys(dimensionedTables),
]

const registerRollable = (
  tableOrBundle: Table | TableBundle,
  identifier: string,
): RegisteredRollable => {
  if (!identifier.startsWith('/')) {
    throw new Error('identifier must be absolute (start with "/")')
  }
  let registeredRollable: RegisteredRollable
  if ('tables' in tableOrBundle) {
    const bundle = tableOrBundle
    registeredRollable = new RegisteredBundle(
      identifier,
      bundle.tables,
      bundle.title,
      bundle.extraResults,
    )
  } else {
    const table = tableOrBundle
    registeredRollable = new RegisteredTable(
      identifier,
      table.dice,
      table.rows,
      table.title,
      table.inputs,
      table.extraResults,
      table.autoEvaluate,
      table.selectable,
      table.selectablePrompt,
    )
  }

  registry[identifier] = registeredRollable
  return registeredRollable
}

export const loadMultiBundle = async (
  identifier: string,
): Promise<Registry> => {
  const contents = fs.readFileSync(
    resolve(TABLE_ROOT, '.' + identifier + '.multibundle' + YAML_EXT),
    {
      encoding: 'utf8',
    },
  )

  const yml: {
    bundles: {[key: string]: {relative?: string; bundle: TableBundle}}
  } = YAML.parse(contents, {merge: true})

  const output: {[key: string]: RegisteredRollable} = {}
  for (const bundleKey of Object.keys(yml.bundles)) {
    const bundleRef = yml.bundles[bundleKey]
    const bundleIdentifier = resolve(
      dirname(identifier),
      bundleRef.relative ? bundleRef.relative : '',
      bundleKey,
    )
    output[bundleKey] = registerRollable(bundleRef.bundle, bundleIdentifier)
  }

  return output
}

const registerRollables = (
  tables: Array<Table | TableBundle>,
  identifier: string,
  identifierSuffixes?: string[],
): RegisteredRollable[] => {
  if (
    tables.length > 1 &&
    (identifierSuffixes === undefined ||
      identifierSuffixes.length < tables.length)
  ) {
    throw new Error('must provide identifier suffixes for each rollable')
  }

  return tables.map((table, index) => {
    const fullIdentifier = identifierSuffixes
      ? identifier + '/' + identifierSuffixes[index]
      : identifier
    return registerRollable(table, fullIdentifier)
  })
}

const registerTableFromYaml = (
  filePath: string,
): RegisteredRollable | RegisteredRollable[] => {
  let identifierPath = dirname(filePath.replace(TABLE_ROOT, ''))
  if (!identifierPath.endsWith('/')) {
    identifierPath += '/'
  }
  const identifier = identifierPath + basename(filePath, YAML_EXT)
  const contents = fs.readFileSync(filePath, {
    encoding: 'utf8',
  })
  const yml = YAML.parse(contents)

  let rollable: Table | TableBundle
  if (isBundle(yml)) {
    rollable = yml
  } else if (isTable(yml)) {
    rollable = prepareTable(identifier, yml)
  } else if (isMultiDimensionalTable(yml)) {
    const dimensionIdentifiers = getDimensionIdentifiers(yml)
    dimensionedTables[identifier] = {
      identifier,
      title: yml.title,
      dimensions: yml.dimensions,
      dimensionIdentifiers,
      selectableDimension: yml.selectableDimension,
      selectableDimensionPrompt: yml.selectableDimensionPrompt,
    }
    return registerRollables(
      prepareMultiDimensionalTable(identifier, yml),
      identifier,
      dimensionIdentifiers,
    )
  } else {
    console.log(yml)
    throw new Error(`not proper format for table/bundle ${filePath}`)
    // return null
  }

  return registerRollable(rollable, identifier)
}

export const getRollable = async (
  path: string,
  relativeTo?: string,
  dimension?: number | string,
): Promise<RegisteredRollable> => {
  const requested = path
  if (path.startsWith('.') || path.startsWith('$/')) {
    if (!relativeTo) {
      throw new Error('trying to get relative table without reference')
    }

    const authoredAt = authoringIdentifier(relativeTo)
    const relativeToDir = path.startsWith('$/')
      ? authoredAt
      : dirname(authoredAt)

    const referencePath = resolve('/', relativeToDir)
    path = resolve(referencePath, path.replace(/^\$\//, ''))
  } else if (!path.startsWith('/')) {
    path = '/' + path
  }
  if (path in registry) {
    return registry[path]
  }

  if (path in dimensionedTables) {
    return await getDimensionOfTable(dimensionedTables[path], dimension)
  }

  const namespaced = Object.keys(registry).filter((key) =>
    key.startsWith(path + '/'),
  )
  if (namespaced.length > 0) {
    throw new RollableNotFoundError(
      `${path} is a namespace, not a rollable`,
      {requested, resolved: path, relativeTo, namespaced: namespaced.slice(0, 6)},
    )
  }

  const filePath = resolve(TABLE_ROOT, '.' + path + YAML_EXT)
  if (!fs.existsSync(filePath)) {
    throw new RollableNotFoundError(`no rollable at ${path}`, {
      requested,
      resolved: path,
      relativeTo,
      filePath,
      candidates: nearMisses(path, getRegistryKeys()),
    })
  }

  console.debug(`loading ${path}`)
  const registered = registerTableFromYaml(filePath)
  if (Array.isArray(registered)) {
    // A multi-dimensional table; registering it indexed its root.
    return await getDimensionOfTable(dimensionedTables[path], dimension)
  }
  return registered
}

export const makeTableRef = (
  path: string,
  count?: number | string,
): TableRef => ({
  path,
  rollCount: count === undefined ? 1 : count,
})

const loadTablesInDirectory = async (
  dir: string,
  indent = 0,
): Promise<void> => {
  for (const entry of fs.readdirSync(dir)) {
    const entryPath = resolve(dir, entry)
    const stats = fs.statSync(entryPath)
    if (stats.isDirectory()) {
      if (DEBUG) {
        console.debug('  '.repeat(indent) + chalk.cyan(entry))
      }
      loadTablesInDirectory(entryPath, indent + 1)
    } else if (
      extname(entryPath) === YAML_EXT &&
      basename(entryPath, YAML_EXT).endsWith('.multibundle')
    ) {
      if (DEBUG) {
        console.debug('  '.repeat(indent) + chalk.magenta(entry))
      }
      // console.log(entryPath.split(TABLE_ROOT)[1].split(".multibundle")[0])
      await loadMultiBundle(
        entryPath.split(TABLE_ROOT)[1].split('.multibundle')[0],
      )
    } else if (extname(entryPath) === YAML_EXT) {
      if (DEBUG) {
        console.debug('  '.repeat(indent) + chalk.whiteBright(entry))
      }
      try {
        registerTableFromYaml(entryPath)
      } catch (e) {
        console.error(e)
        throw new Error(`error registering table ${entryPath}`)
      }
    }
  }
}

export const loadAllTables = async (
  root = TABLE_ROOT,
): Promise<RegisteredRollable[]> => {
  await loadTablesInDirectory(root)
  return Object.values(registry)
}

export const tablesInDirectory = (dir: string) => (): RegisteredRollable[] =>
  Object.values(registry).filter((t) => t.identifier.startsWith(dir))

export const randomTable = (): RegisteredTable => {
  const rollables = Object.values(registry)
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const rollable = rollables[Math.floor(Math.random() * rollables.length)]
    if (isTable(rollable)) {
      return rollable
    }
  }
}
