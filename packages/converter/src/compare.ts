/**
 * Rolls every number of every v2 table in both v2 and v3 and reports where they
 * disagree, other than where the settings say they should. The dice
 * all fall the same way throughout a comparison, so it doesn't matter that the
 * two versions roll things in a different order.
 */
import {isDeepStrictEqual} from 'node:util'
import {join, resolve} from 'node:path'
import {readTableFiles} from '@rolltables/cli/files'
import {load, type Result, type Run, type Step} from '@rolltables/core'
import * as YAML from 'yaml'
import {CONVERSION, OUTPUT, readSettings} from './places.ts'
import {followV2} from './values.ts'

/**
 * How far up each die lands, from its lowest face to its highest. Every number
 * is rolled with the first, and one number for each row with the others.
 */
const FALLS = [0.5, 0, 0.29, 0.71, 0.999]

/**
 * How many tables deep to compare. Each table is compared in its own right, so
 * this only needs to be deep enough to see the values passed on to others.
 */
const DEPTH = 3
/** v2 goes no deeper than this, which is how to have it stop sooner. */
const V2_DEPTH = 10

/** One table's roll, whichever version made it. */
type Rolled = {
  path?: string
  title?: string
  total?: number
  texts: string[]
  under: Rolled[]
}

// What is used of v2. It is imported by path because it isn't a real package.
type V2Ref = {path: string; unique?: boolean; ignore?: unknown}
type V2Table = {
  identifier: string
  dice: unknown
  rows: {
    text: string
    range: number | number[]
    meta?: V2Ref[]
    inlineTables?: V2Table[]
  }[]
  inputs?: Record<string, V2Ref>
  rowForRoll(total: number): object | undefined
  autoEvaluate?: boolean
  clone(): V2Table
  roll(options: object): Promise<V2Roll>
}
type V2Bundle = {identifier: string; tables: V2Ref[]}
type V2Roll = {
  table: {identifier: string; title: string}
  total: number
  row: {text: string}
  extraResults?: {text: string}
  evaluatedTables?: V2Result[][]
}
type V2Result = V2Roll | {text: string}

const V2 = resolve(import.meta.dirname, '../../rolltables')
process.env.FORCE_COLOR = '0'
process.chdir(V2) // v2 finds the tables from here.
const v2 = async <T>(file: string) => (await import(join(V2, 'src', file))) as T
const {getRegistry, loadAllTables} = await v2<{
  getRegistry(): Record<string, V2Table | V2Bundle>
  loadAllTables(): Promise<(V2Table | V2Bundle)[]>
}>('tables.ts')
const {rollBundleOrTable} = await v2<{
  rollBundleOrTable(
    rollable: V2Table | V2Bundle,
    options: object,
  ): Promise<V2Result[][]>
}>('rolltables.ts')
const {getDiceRange} = await v2<{
  getDiceRange(dice: unknown): {min: number; max: number}
}>('range.ts')

const settings = readSettings()
/** Whether the settings say that this number, or `settings`, should differ. */
const isExpected = (path: string, at: number | 'settings'): boolean =>
  (settings.expected[path] ?? []).some((one) => {
    if (at === 'settings' || typeof one === 'number') return one === at
    const [from, to] = one.split('-').map(Number)
    return at >= from && at <= to
  })

const v3Files = readTableFiles(OUTPUT)

/**
 * `unique` and `ignore` would try forever with dice that never change, so such
 * a link rolls a d1 instead. The links' options are compared on their own.
 */
const steady = <Link extends object>(link: Link): Link =>
  'unique' in link || 'ignore' in link
    ? {...link, unique: undefined, ignore: undefined, dice: 'd1'}
    : link
const allSteady = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(allSteady)
  if (typeof value !== 'object' || value === null) return value
  return steady(
    Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, allSteady(inner)]),
    ),
  )
}

const isTable = (one: V2Table | V2Bundle): one is V2Table => 'rows' in one

/** v2 made a table of each column: `/society/condition/core`. */
const columnOf = (path: string): {path: string; column?: number} => {
  const root = path.slice(0, path.lastIndexOf('/'))
  const names = columnNames.get(root)
  if (!names) return {path}
  const column = names.findIndex(
    (name) =>
      path ===
      `${root}/${name
        .toLowerCase()
        .replace(/[^0-9a-z]/, '-')
        .replace(/--+/, '-')}`,
  )
  return column === -1 ? {path} : {path: root, column: column + 1}
}
const columnNames = new Map<string, string[]>()
for (const {path, text} of v3Files) {
  const {columns} = YAML.parse(text) as {columns?: Record<string, string[]>}
  if (columns)
    columnNames.set(`/${path.replace(/\.yml$/, '')}`, Object.values(columns)[0])
}

/** v2 wrote `2d6 (7)` and `(7)` where v3 writes `7`. */
const V2_TOTAL =
  /(?:(?:[+-]?\d*d\d+(?:×\d+)?|[+-]\d+|\b\d+)+ )?\(([+-]?\d[\d,]*)\)/g
const withoutDice = (text: string): string =>
  text.replace(V2_TOTAL, (_, total: string) => total.replaceAll(',', ''))
/** Twice, for the texts that put brackets of their own around the dice. */
const plain = (text: string): string =>
  withoutDice(withoutDice(text.replace(/\*(.*? \(\d+%\))\*/g, '$1')))
    .replace(/\s+/g, ' ')
    .trim()

/** In one order, since v2 rolled a row's inline tables last. */
const inOrder = (rolls: Rolled[]): Rolled[] =>
  rolls
    .map((roll) => ({roll, key: JSON.stringify(roll)}))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({roll}) => roll)

const deferredFrom = (from: string, to: string): boolean =>
  settings.deferred.some(
    ({within, to: targets}) =>
      from.startsWith(`${within}/`) && targets.includes(to),
  )

const fromV2 = (results: V2Result[][] = []): Rolled => {
  const all: Rolled = {texts: [], under: []}
  for (const result of results.flat()) {
    if (!('row' in result)) {
      all.texts.push(plain(result.text))
      continue
    }
    const {path, column} = columnOf(result.table.identifier)
    const inside = fromV2(result.evaluatedTables)
    const names = columnNames.get(path)
    all.under.push({
      path: path.endsWith('/__inline') ? undefined : path,
      title: column
        ? result.table.title.replace(` (${names![column - 1]})`, '')
        : result.table.title,
      total: result.total,
      texts: [
        ...(result.extraResults ? [plain(result.extraResults.text)] : []),
        plain(result.row.text),
        ...inside.texts,
      ],
      under: inside.under,
    })
  }
  all.under = inOrder(all.under)
  return all
}

const fromSteps = (steps: Step[], depth = 0): Rolled => {
  const all: Rolled = {texts: [], under: []}
  for (const step of steps) {
    if (step.error) all.texts.push(`Error: ${step.error}`)
    if (step.kind === 'text') all.texts.push(plain(step.plain))
    if (step.kind !== 'generate') continue
    for (const run of step.runs) {
      const inside = fromV3(run, depth)
      // v2 put a bundle's results straight in among those around it.
      if (run.total === undefined) {
        all.texts.push(...inside.texts)
        all.under.push(...inside.under)
      } else all.under.push(inside)
    }
  }
  all.under = inOrder(all.under)
  return all
}

const fromV3 = (run: Run, depth: number): Rolled => {
  const isBundle = run.total === undefined
  const steps = run.steps.filter(
    ({kind}) => isBundle || kind !== 'generate' || depth < DEPTH,
  )
  const {texts, under} = fromSteps(steps, isBundle ? depth : depth + 1)
  return {
    path: run.target.path,
    title: run.target.title,
    total: run.total,
    // A v2 row without text was an empty text; in v3 it has none.
    texts: run.error
      ? [`Error: ${run.error}`]
      : texts.length || isBundle
        ? texts
        : [''],
    under,
  }
}

const different = new Map<string, string>()
let expected = 0
const differ = (
  path: string,
  at: number | 'settings' | undefined,
  message: string,
): void => {
  if (at !== undefined && isExpected(path, at)) expected++
  else if (!different.has(path)) different.set(path, message)
}

/** Reports the innermost rolls that disagree. */
const compare = (old: Rolled, now: Rolled, at: string): void => {
  if (isDeepStrictEqual(old, now)) return
  const path = old.path ?? at
  const {under: oldUnder, ...oldSelf} = old
  const {under: nowUnder, ...nowSelf} = now
  if (!isDeepStrictEqual(oldSelf, nowSelf))
    differ(
      path,
      old.total,
      `v2 ${JSON.stringify(oldSelf)}\n  v3 ${JSON.stringify(nowSelf)}`,
    )
  else if (oldUnder.length !== nowUnder.length)
    differ(
      path,
      old.total,
      `v2 rolls ${oldUnder.length} under ${JSON.stringify(old.texts)}, v3 ${nowUnder.length}`,
    )
  else oldUnder.forEach((one, index) => compare(one, nowUnder[index], path))
}

/** The options that aren't written alike in v2 and v3. The rolls cover them. */
const CHANGED = ['store', 'export', 'dimension', 'with', 'deferred', 'meta']
/**
 * What a file says besides its rows' texts: its links with their options, and
 * each rollable's dice, title, instructions and choice hint.
 */
const saidIn = (value: unknown, from: string): object[] => {
  if (typeof value !== 'object' || value === null) return []
  if (Array.isArray(value)) return value.flatMap((one) => saidIn(one, from))
  const {path, roll = path, ...rest} = value as Record<string, unknown>
  const said: object[] = []
  if (typeof roll === 'string')
    said.push({
      target: followV2(from, roll),
      ...Object.fromEntries(
        Object.entries(rest).filter(([key]) => !CHANGED.includes(key)),
      ),
    })
  if (
    'rows' in rest ||
    'tables' in rest ||
    ('do' in rest && !('row' in rest))
  ) {
    const {title, dice, instructions, choose, selectablePrompt} = rest
    said.push({
      title,
      dice: dice === '#' ? undefined : dice,
      instructions,
      choose: choose ?? selectablePrompt,
    })
  }
  const slots = rest.slots ?? rest.inputs ?? {}
  if (!Array.isArray(slots))
    for (const [slot, spec] of Object.entries(slots))
      said.push(
        {slot},
        ...saidIn(typeof spec === 'string' ? {roll: spec} : spec, from),
      )
  for (const [key, inner] of Object.entries({...rest, roll}))
    if (!['inputs', 'slots', 'fallbacks'].includes(key))
      said.push(...saidIn(inner, from))
  return said
}

// v2 complains of tables whose rows go past their dice, which v3 allows.
const {error} = console
console.error = () => {}
const rollables = await loadAllTables()
console.error = error

/**
 * A slot only wants its table's text, but v2 rolls that table's links too, and
 * starts counting how deep it is again. So it gets a copy that has no links.
 */
const textOnly = (from: string, link: string): string => {
  const path = followV2(from, link)
  const registry = getRegistry()
  const table = registry[path]
  if (!table || !isTable(table)) return path
  const copy = `${path}/text-only`
  registry[copy] ??= Object.assign(table.clone(), {autoEvaluate: false})
  return copy
}

for (const rollable of rollables) {
  const from = columnOf(rollable.identifier).path
  /** Takes away what the comparison leaves out, before v2 rolls it. */
  const prepare = (refs: V2Ref[] = []): V2Ref[] =>
    refs
      .filter(({path}) => !deferredFrom(from, followV2(from, path)))
      .map(steady)
  const prepareTable = ({rows, inputs}: V2Table): void => {
    for (const row of rows) {
      row.meta = prepare(row.meta)
      // Written the way v3 has it, for the texts to be the same.
      row.text = row.text.replace(
        /\[\[(\d+) percent ([^[\]]+)\]\]/g,
        '[[$2 ($1%)]]',
      )
      row.inlineTables?.forEach(prepareTable)
    }
    for (const [slot, ref] of Object.entries(inputs ?? {}))
      inputs![slot] = {...prepare([ref])[0], path: textOnly(from, ref.path)}
  }
  if (isTable(rollable)) prepareTable(rollable)
  else rollable.tables = prepare(rollable.tables)
}

const currentDepth = V2_DEPTH - DEPTH
const v3Paths = new Set(
  v3Files.map(({path}) => `/${path.replace(/\.yml$/, '')}`),
)
type Roll = {
  path: string
  /** Whether a number before it already led to the same row. */
  again: boolean
  roll: () => Promise<V2Result[][]>
}
const rolls: Roll[] = []
const files = v3Files.map(({path, text}) => ({
  path,
  text: JSON.stringify(allSteady(YAML.parse(text))),
}))
for (const rollable of rollables) {
  const {path, column} = columnOf(rollable.identifier)
  if (!v3Paths.has(path)) {
    differ(path, undefined, 'It is missing from v3.')
    continue
  }
  const add = (options: object, again: boolean, roll: Roll['roll']) => {
    const link = {
      roll: path,
      ...options,
      ...(column && {with: {[settings.columns[path]]: column}}),
    }
    files.push({
      path: `compare/${rolls.length}.yml`,
      text: JSON.stringify({do: [link]}),
    })
    rolls.push({path, again, roll})
  }
  if (!isTable(rollable)) {
    add({}, false, () => rollBundleOrTable(rollable, {currentDepth}))
    continue
  }
  // A modifier can take a total past the dice, as far as there are rows.
  const ends = rollable.rows.flatMap(({range}) => range)
  const dice = getDiceRange(rollable.dice)
  const min = Math.min(dice.min, ...ends)
  const max = Math.max(dice.max, ...ends)
  let last: object | undefined
  for (let total = min; total <= max; total++) {
    const row = rollable.rowForRoll(total)
    add({total}, row === last, async () => [
      [await rollable.roll({total, currentDepth, context: {}})],
    ])
    last = row
  }
}

/**
 * A table that rolls itself again on what the dice always show never ends. v3
 * then gives up where v2 stopped sooner, which says nothing about the tables.
 */
const isEndless = ({root, errors}: Result): boolean =>
  errors.length > 0 && JSON.stringify(root).includes('so it goes no further.')
let endless = 0

const library = load(files)
for (const {path, message, minor} of library.problems)
  if (!minor) differ(path, undefined, `It doesn't load: ${message}`)
for (const fall of FALLS) {
  Math.random = () => fall
  const dice = (sides: number) => Math.floor(fall * sides) + 1
  for (const [index, {path, again, roll}] of rolls.entries()) {
    if (again && fall !== FALLS[0]) continue
    const {result}: {result: Result} = library.run(
      `compare/${index}`,
      {},
      {dice},
    )
    if (isEndless(result)) endless++
    else compare(fromV2(await roll()), fromSteps(result.root.steps), path)
  }
}

const v2Files = readTableFiles(join(CONVERSION, '../tables'))
const v3Texts = new Map(v3Files.map(({path, text}) => [path, text]))
for (const {path, text} of v2Files) {
  const now = v3Texts.get(path)
  if (now === undefined) continue // One of the files that held many bundles.
  const at = `/${path.replace(/\.yml$/, '')}`
  const old = saidIn(YAML.parse(text), at)
  if (!isDeepStrictEqual(old, saidIn(YAML.parse(now), at)))
    differ(
      at,
      'settings',
      'Its links or their options differ, or its dice, title, instructions or choice hint.',
    )
}

for (const [path, message] of different) console.log(`${path}\n  ${message}`)
console.log(
  `${rolls.length} numbers compared, and each row with the dice falling ${FALLS.length} ways. ` +
    `${endless} never ended, so only their links were compared. ` +
    `${expected} differ as the settings say they should. ` +
    `${different.size} tables differ from v2 in other ways.`,
)
process.exitCode = different.size ? 1 : 0
