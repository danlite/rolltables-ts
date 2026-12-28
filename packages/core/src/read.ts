/** Reads one file of v3 YAML (`docs/v3-syntax.md`) into the model. */
import * as YAML from 'yaml'
import {isDice} from './dice.ts'
import type {
  Bundle,
  Columns,
  Command,
  GenerateCommand,
  GenerateOptions,
  IgnoreItem,
  Row,
  Scale,
  Slot,
  StoreCommand,
  Table,
  TableFile,
  Target,
  TextCommand,
  Value,
} from './model.ts'
import {
  isName,
  isNumber,
  isPath,
  isReadableName,
  isSlotName,
  parseText,
  readRange,
  readRanges,
  readValue,
} from './notation.ts'

export type FileProblem = {
  message: string
  /** The place in the file, such as `rows[2].do[0]`. Empty for the whole file. */
  where: string
  /** Counted from 1. */
  line?: number
  /** The table can be rolled all the same. */
  minor?: true
}

export type ReadFile = {
  file?: TableFile
  problems: FileProblem[]
  /** Where each row, command, slot and inline rollable was written. */
  places: Map<object, string>
  lineOf(where: string): number | undefined
}

type Dict = Record<string, unknown>

const isDict = (value: unknown): value is Dict =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const join = (where: string, key: string): string =>
  where === '' ? key : `${where}.${key}`

const SHARED_KEYS = ['title', 'instructions', 'inputs', 'scales', 'fallbacks']
const TABLE_KEYS = ['dice', 'choose', 'stores', 'columns', 'slots', 'rows']
const FILE_KEYS = [...SHARED_KEYS, ...TABLE_KEYS, 'do', 'scale']
const OPTION_KEYS = [
  'rollCount',
  'unique',
  'ignore',
  'modifier',
  'total',
  'dice',
  'title',
  'export',
  'with',
  'deferred',
]
const STORES: Record<string, StoreCommand['op']> = {
  store: 'set',
  add: 'add',
  subtract: 'subtract',
}

/** Drops unset keys, so a model holds only what was written. */
const defined = <T extends object>(object: T): T =>
  Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined),
  ) as T

const orUnset = <T>(list: T[]): T[] | undefined =>
  list.length ? list : undefined

class Reader {
  readonly problems: FileProblem[] = []
  readonly places = new Map<object, string>()
  /** Rows whose range starts with a single digit, as it was written. */
  private readonly unpadded = new Map<Row, string>()
  /** The slots of the table being read. */
  private slotNames: ReadonlySet<string> = new Set()
  private readonly cutOff: ReadonlySet<string>

  /** @param cutOff the places where YAML ended plain text at ` #` */
  constructor(cutOff: ReadonlySet<string>) {
    this.cutOff = cutOff
  }

  private report(where: string, message: string): void {
    this.problems.push({where, message})
  }

  private place<T extends object>(where: string, node: T): T {
    this.places.set(node, where)
    return node
  }

  private unknownKeys(value: Dict, known: string[], where: string): void {
    for (const key of Object.keys(value))
      if (!known.includes(key))
        this.report(join(where, key), `Unknown key "${key}".`)
  }

  private string(value: unknown, where: string): string | undefined {
    if (typeof value === 'string' && value.trim() !== '') {
      if (this.cutOff.has(where))
        this.report(
          where,
          'YAML cut this text off at " #". Put the text in quotes, or move the comment to a line of its own.',
        )
      return value.trim()
    }
    this.report(
      where,
      typeof value === 'string' || value === null
        ? 'Expected text here.'
        : typeof value === 'object'
          ? 'Expected text here. Text that contains ": " needs quotes.'
          : `YAML read this as ${typeof value === 'number' ? 'the number ' : ''}${JSON.stringify(value)}, not as text. Put it in quotes.`,
    )
    return undefined
  }

  private name(value: unknown, where: string): string | undefined {
    if (typeof value === 'string' && isName(value.trim())) return value.trim()
    this.report(
      where,
      typeof value === 'string' && value.startsWith('$')
        ? `Names starting with "$" are reserved, so "${value}" can't be used here.`
        : `${JSON.stringify(value)} can't be used as a name. A name starts with a letter, has no spaces, and can't look like dice.`,
    )
    return undefined
  }

  private value(value: unknown, where: string): Value | undefined {
    const read =
      typeof value === 'number' && Number.isInteger(value)
        ? ({kind: 'number', value} as const)
        : typeof value === 'string'
          ? readValue(value)
          : undefined
    if (!read)
      this.report(
        where,
        `Can't read ${JSON.stringify(value)} as a value. A value is a whole number, dice or a name.`,
      )
    return read
  }

  private dice(value: unknown, where: string): string | undefined {
    if (typeof value === 'string' && isDice(value))
      return value.replace(/\s+/g, '')
    this.report(where, `Can't read ${JSON.stringify(value)} as dice.`)
    return undefined
  }

  private path(value: unknown, where: string): string | undefined {
    if (typeof value === 'string' && isPath(value.trim())) return value.trim()
    this.report(
      where,
      `Can't read ${JSON.stringify(value)} as a path. A path starts with ./, ../, $/ or /.`,
    )
    return undefined
  }

  private text(value: string, where: string): TextCommand {
    return {
      type: 'text',
      parts: parseText(value, this.slotNames, (message) =>
        this.report(where, message),
      ),
    }
  }

  private list(value: unknown, where: string): unknown[] {
    if (Array.isArray(value)) return value
    this.report(where, 'Expected a list here.')
    return []
  }

  /** Reads each item of a list, leaving out those that couldn't be read. */
  private each<T>(
    value: unknown,
    where: string,
    read: (item: unknown, where: string) => T | undefined,
  ): T[] {
    return this.list(value, where).flatMap((item, index) => {
      const result = read(item, `${where}[${index}]`)
      return result === undefined ? [] : [result]
    })
  }

  private entries(value: unknown, where: string): [string, unknown][] {
    if (isDict(value)) return Object.entries(value)
    this.report(where, 'Expected names and what they stand for here.')
    return []
  }

  file(value: unknown, where: string): TableFile | undefined {
    const outerSlots = this.slotNames
    this.slotNames = new Set()
    const file = this.readFile(value, where)
    this.slotNames = outerSlots
    return file && this.place(where, file)
  }

  private readFile(value: unknown, where: string): TableFile | undefined {
    if (!isDict(value)) {
      this.report(where, 'Expected a table, bundle or scale here.')
      return undefined
    }
    this.unknownKeys(value, FILE_KEYS, where)

    /** Reads a key if the file has it. */
    const get = <T>(
      key: string,
      read: (value: unknown, where: string) => T,
    ): T | undefined =>
      value[key] === undefined ? undefined : read(value[key], join(where, key))
    const string = this.string.bind(this)
    const title = get('title', string)

    if (value.scale !== undefined) {
      const extras = Object.keys(value).filter(
        (key) => FILE_KEYS.includes(key) && key !== 'title' && key !== 'scale',
      )
      if (extras.length)
        this.report(
          where,
          `A scale holds only a title and its names, but this also has ${extras.join(', ')}.`,
        )
      const names = get('scale', (list, at) => this.each(list, at, string))
      if (!names?.length) {
        this.report(where, 'A scale needs at least one name.')
        return undefined
      }
      this.repeated(names, join(where, 'scale'))
      const scale: Scale = {kind: 'scale', title, names}
      return defined(scale)
    }

    // Slots come first, because text is read differently with them.
    const slots = get('slots', (dict, at) => this.slots(dict, at)) ?? []
    const shared = {
      title,
      instructions: get('instructions', string),
      inputs: get('inputs', (list, at) =>
        this.each(list, at, this.name.bind(this)),
      ),
      scales: get('scales', (dict, at) =>
        this.entries(dict, at).flatMap(([written, scale]) => {
          const name = this.name(written, join(at, written))
          const path = this.path(scale, join(at, written))
          return name && path ? [{name, path}] : []
        }),
      ),
      fallbacks: get('fallbacks', (list, at) =>
        this.each(list, at, this.fallback.bind(this)),
      ),
    }
    const body = get('do', (list, at) =>
      this.each(list, at, this.command.bind(this)),
    )

    if (value.rows === undefined) {
      if (value.do === undefined) {
        this.report(
          where,
          'Nothing to roll: a table needs rows, and a bundle needs do.',
        )
        return undefined
      }
      const extras = TABLE_KEYS.filter((key) => value[key] !== undefined)
      if (extras.length)
        this.report(
          where,
          `${extras.join(', ')} only ${extras.length > 1 ? 'apply' : 'applies'} to a table, and this has no rows.`,
        )
      const bundle: Bundle = {kind: 'bundle', ...shared, body: body ?? []}
      return defined(bundle)
    }

    const columns = get('columns', (dict, at) => this.columns(dict, at))
    const rows =
      get('rows', (list, at) => this.each(list, at, this.row.bind(this))) ?? []
    if (Array.isArray(value.rows) && value.rows.length === 0)
      this.report(join(where, 'rows'), 'A table needs at least one row.')
    this.checkRows(rows, columns)
    const dice = get('dice', this.dice.bind(this))
    if (dice === 'd100' || dice === '1d100') this.checkPadding(rows)
    const table: Table = {
      kind: 'table',
      ...shared,
      dice,
      choose: get('choose', string),
      stores: get('stores', this.name.bind(this)),
      columns,
      slots: orUnset(slots),
      body,
      rows,
    }
    return defined(table)
  }

  private repeated(names: string[], where: string): void {
    const repeats = names.filter((name, index) => names.indexOf(name) < index)
    if (repeats.length)
      this.report(where, `${repeats.join(', ')} appears more than once.`)
  }

  private columns(value: unknown, where: string): Columns | undefined {
    const entries = this.entries(value, where)
    const [written, columns] = entries[0] ?? []
    if (entries.length !== 1) {
      this.report(
        where,
        'columns names the one input that picks the column, then lists the columns or gives the path of a scale.',
      )
      return undefined
    }
    const at = join(where, written)
    const input = this.name(written, at)
    if (!input) return undefined
    if (typeof columns === 'string') {
      const scale = this.path(columns, at)
      return scale === undefined ? undefined : {input, scale}
    }
    const names = this.each(columns, at, this.string.bind(this))
    this.repeated(names, at)
    return names.length ? {input, names} : undefined
  }

  private row(value: unknown, where: string): Row | undefined {
    if (!isDict(value)) {
      // A blank row is a row all the same, if it is written as "".
      if (value === '') return this.place(where, {body: []})
      const text = this.string(value, where)
      return text === undefined ? undefined : this.rowWith(text, [], where)
    }

    if (value.row === undefined) {
      this.report(
        where,
        'A row is text, or "row" plus "do". Text that contains ": " needs quotes.',
      )
      return undefined
    }
    this.unknownKeys(value, ['row', 'do'], where)
    const commands =
      value.do === undefined
        ? []
        : this.each(value.do, join(where, 'do'), this.command.bind(this))
    // With `do` to say what the row does, `row` can be a range alone.
    const alone =
      typeof value.row === 'number' || typeof value.row === 'string'
        ? readRanges(String(value.row).trim())
        : ''
    if (typeof alone !== 'string')
      return this.ranged(
        this.place(where, {ranges: alone, body: commands}),
        String(value.row),
      )
    // A row without a range can still have all its text in `do`.
    if (value.row === '' && commands.length)
      return this.place(where, {body: commands})
    const text = this.string(value.row, join(where, 'row'))
    return text === undefined ? undefined : this.rowWith(text, commands, where)
  }

  /** A row written as `range|text`, or as text alone. */
  private rowWith(
    written: string,
    commands: Command[],
    where: string,
  ): Row | undefined {
    const row: Row = {body: []}
    const bar = written.indexOf('|')
    if (bar !== -1) {
      const ranges = readRanges(written.slice(0, bar).trim())
      if (typeof ranges === 'string') {
        this.report(where, ranges)
        return undefined
      }
      row.ranges = ranges
    }
    const text = written.slice(bar + 1).trim()
    if (text !== '') row.body.push(this.place(where, this.text(text, where)))
    row.body.push(...commands)
    this.place(where, row)
    return bar === -1 ? row : this.ranged(row, written.slice(0, bar))
  }

  private ranged(row: Row, written: string): Row {
    const single = written
      .split('/')
      .find((cell) => /^\s*[1-9](?!\d)/.test(cell))
    if (single) this.unpadded.set(row, single.trim())
    return row
  }

  /**
   * On a d100, books and v2 tables write 01-05, which keeps rows aligned. A
   * lone 0 stays as it is, since 00 is 100.
   */
  private checkPadding(rows: Row[]): void {
    for (const row of rows) {
      const written = this.unpadded.get(row)
      if (written === undefined) continue
      const padded = written.replace(/(?<!\d)[1-9](?!\d)/g, '0$&')
      this.problems.push({
        where: this.places.get(row) ?? '',
        message: `Write ${written} with two digits, as in ${padded}, like other d100 tables.`,
        minor: true,
      })
    }
  }

  private checkRows(rows: Row[], columns: Columns | undefined): void {
    if (rows.length === 0) return
    const ranged = rows.some((row) => row.ranges !== undefined)
    // A scale's length isn't known until every file has been read.
    const expected =
      columns && 'names' in columns
        ? columns.names.length
        : columns
          ? undefined
          : 1
    if (columns && !ranged) {
      this.report(
        this.places.get(rows[0]) ?? '',
        'A table with columns needs a range for each column in its rows.',
      )
      return
    }
    for (const row of rows) {
      const at = this.places.get(row) ?? ''
      if ((row.ranges !== undefined) !== ranged) {
        this.report(
          at,
          'This row has no range, but others do. Give every row a range, or none of them.',
        )
      } else if (expected !== undefined && row.ranges) {
        if (row.ranges.length !== expected)
          this.report(at, wrongColumnCount(row.ranges.length, expected))
        else if (row.ranges.every((range) => range === null))
          this.report(at, 'A row needs a range in at least one column.')
      }
    }
  }

  private fallback(
    value: unknown,
    where: string,
  ): GenerateCommand | StoreCommand | undefined {
    const command = this.command(value, where)
    if (!command) return undefined
    if (command.type === 'text')
      this.report(
        where,
        'A fallback fills in a missing value, so it is a roll or a store.',
      )
    else if (command.type === 'store' && command.op !== 'set')
      this.report(
        where,
        'A fallback runs when a value is missing, so there is nothing to add to or subtract from. Use store.',
      )
    else if (command.type === 'generate' && !command.export)
      this.report(
        where,
        'A fallback roll needs export, to say which values it fills.',
      )
    else return command
    return undefined
  }

  private command(value: unknown, where: string): Command | undefined {
    const command = this.readCommand(value, where)
    return command && this.place(where, command)
  }

  private readCommand(value: unknown, where: string): Command | undefined {
    if (!isDict(value)) {
      const text = this.string(value, where)
      return text === undefined ? undefined : this.text(text, where)
    }

    const kinds = Object.keys(value).filter(
      (key) => key === 'roll' || Object.hasOwn(STORES, key),
    )
    if (kinds.length !== 1) {
      this.report(
        where,
        'A command is text, or exactly one of roll, store, add and subtract. Text that contains ": " needs quotes.',
      )
      return undefined
    }
    const [kind] = kinds

    if (kind !== 'roll') {
      this.unknownKeys(value, [kind], where)
      const at = join(where, kind)
      const values = this.entries(value[kind], at).flatMap(
        ([written, stored]) => {
          const name = this.name(written, join(at, written))
          const read = this.value(stored, join(at, written))
          return name && read ? [{name, value: read}] : []
        },
      )
      return values.length
        ? {type: 'store', op: STORES[kind], values}
        : undefined
    }

    this.unknownKeys(value, ['roll', ...OPTION_KEYS], where)
    const target = this.target(value.roll, join(where, 'roll'))
    const options = this.options(value, where)
    return target && {type: 'generate', target, ...options}
  }

  private target(value: unknown, where: string): Target | undefined {
    if (!isDict(value)) {
      const path = this.path(value, where)
      return path === undefined ? undefined : {path}
    }
    const inline = this.file(value, where)
    if (inline?.kind === 'scale') {
      this.report(
        where,
        "A scale can't be rolled. It goes in a file of its own.",
      )
      return undefined
    }
    return inline && {inline}
  }

  private slots(value: unknown, where: string): Slot[] {
    const entries = this.entries(value, where)
    const slots = entries.flatMap(([name, spec]) => {
      const slot = this.slot(name, spec, join(where, name))
      return slot ? [this.place(join(where, name), slot)] : []
    })
    this.slotNames = new Set(entries.map(([name]) => name))
    return slots
  }

  private slot(name: string, value: unknown, where: string): Slot | undefined {
    if (!isSlotName(name)) {
      this.report(where, `"${name}" can't be used as a slot's name.`)
      return undefined
    }
    const spec = isDict(value) && 'roll' in value ? value : {roll: value}
    this.unknownKeys(spec, ['roll', ...OPTION_KEYS], where)
    const target = this.target(
      spec.roll,
      spec === value ? join(where, 'roll') : where,
    )
    const options = this.options(spec, where)
    if (options.export || options.deferred)
      this.report(
        where,
        "A slot only takes text from the table it rolls, so it can't export or be deferred.",
      )
    return target && {name, target, ...options}
  }

  private options(value: Dict, where: string): GenerateOptions {
    const get = <T>(
      key: string,
      read: (value: unknown, where: string) => T,
    ): T | undefined =>
      value[key] === undefined ? undefined : read(value[key], join(where, key))
    const readsValue = this.value.bind(this)
    const flag = (written: unknown, at: string): true | undefined => {
      if (typeof written !== 'boolean')
        this.report(at, 'Expected true or false.')
      return written === true ? true : undefined
    }

    const options: GenerateOptions = defined({
      rollCount: get('rollCount', readsValue),
      unique: get('unique', flag),
      ignore: get('ignore', (written, at) => this.ignore(written, at)),
      modifier: get('modifier', readsValue),
      total: get('total', readsValue),
      dice: get('dice', this.dice.bind(this)),
      title: get('title', this.string.bind(this)),
      deferred: get('deferred', flag),
      export: get('export', (written, at) => this.exports(written, at)),
      with: get('with', (written, at) =>
        this.entries(written, at).flatMap(([key, given]) => {
          const name = this.name(key, join(at, key))
          const read = this.value(given, join(at, key))
          return name && read ? [{name, value: read}] : []
        }),
      ),
    })

    if (options.total) {
      const clashes = (
        ['dice', 'ignore', 'unique', 'rollCount'] as const
      ).filter((key) => options[key] !== undefined)
      if (clashes.length)
        this.report(
          where,
          `total picks the row in place of dice, so it can't be combined with ${clashes.join(', ')}.`,
        )
    }
    if (options.export && options.rollCount)
      this.report(where, "A roll that sets a rollCount can't export.")
    if (options.export && options.deferred)
      this.report(where, "A deferred roll can't export.")
    return options
  }

  private ignore(value: unknown, where: string): IgnoreItem[] {
    return (Array.isArray(value) ? value : [value]).flatMap(
      (item): IgnoreItem[] => {
        const text = String(item).trim()
        if (isNumber(text)) return [{kind: 'number', value: parseInt(text, 10)}]
        if (isReadableName(text)) return [{kind: 'name', name: text}]
        const range = readRange(text)
        if (typeof range !== 'string') return [{kind: 'range', ...range}]
        this.report(where, range)
        return []
      },
    )
  }

  private exports(
    value: unknown,
    where: string,
  ): {name: string; from: string}[] {
    const pairs: [string, unknown][] = Array.isArray(value)
      ? value.map((item) => [String(item), item])
      : this.entries(value, where)
    return pairs.flatMap(([name, from]) => {
      if (isName(name) && typeof from === 'string' && isReadableName(from))
        return [{name, from}]
      this.report(
        where,
        'export lists the names to bring up, or pairs that rename them, new name first ({roadRoll: $roll}).',
      )
      return []
    })
  }
}

export const wrongColumnCount = (has: number, expected: number): string =>
  expected === 1
    ? 'This row has ranges for several columns, but the table declares no columns.'
    : `This row has ${has} range${has === 1 ? '' : 's'}, but the table has ${expected} columns.`

/** Finds each place's line, and the plain text that YAML cut off at ` #`. */
const survey = (
  doc: YAML.Document,
  source: string,
  counter: YAML.LineCounter,
) => {
  const lines = new Map<string, number>()
  const cutOff = new Set<string>()
  let circular = false

  const visit = (node: unknown, where: string, inside: unknown[]): void => {
    if (YAML.isAlias(node)) {
      const target = node.resolve(doc)
      if (inside.includes(target)) circular = true
      else visit(target, where, inside)
      return
    }
    if (!YAML.isNode(node) || !node.range) return
    if (!lines.has(where)) lines.set(where, counter.linePos(node.range[0]).line)
    if (YAML.isScalar(node)) {
      const after = source.slice(node.range[1])
      if (node.type === 'PLAIN' && /^[ \t]+#/.test(after)) cutOff.add(where)
    } else if (YAML.isMap(node)) {
      for (const {key, value} of node.items) {
        const at = join(where, String(YAML.isScalar(key) ? key.value : key))
        if (YAML.isNode(key) && key.range)
          lines.set(at, counter.linePos(key.range[0]).line)
        visit(value, at, [...inside, node])
      }
    } else if (YAML.isSeq(node)) {
      node.items.forEach((item, index) =>
        visit(item, `${where}[${index}]`, [...inside, node]),
      )
    }
  }
  visit(doc.contents, '', [])
  return {lines, cutOff, circular}
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const readFile = (source: string): ReadFile => {
  const counter = new YAML.LineCounter()
  const doc = YAML.parseDocument(source, {
    lineCounter: counter,
    prettyErrors: false,
  })
  const broken = (problems: FileProblem[]): ReadFile => ({
    problems,
    places: new Map(),
    lineOf: () => undefined,
  })
  const faults = [...doc.errors, ...doc.warnings]
  if (faults.length)
    return broken(
      faults.map((error) => ({
        message: `YAML: ${error.message}`,
        where: '',
        line: counter.linePos(error.pos[0]).line,
      })),
    )

  const {lines, cutOff, circular} = survey(doc, source, counter)
  if (circular)
    return broken([{message: 'YAML: an alias contains itself.', where: ''}])
  let content: unknown
  try {
    content = doc.toJS()
  } catch (error) {
    return broken([{message: `YAML: ${message(error)}`, where: ''}])
  }

  const reader = new Reader(cutOff)
  const file = reader.file(content, '')

  /** The line of a place, or of the nearest thing around it. */
  const lineOf = (where: string): number | undefined => {
    let at = where
    while (at !== '' && !lines.has(at)) {
      const around = Math.max(at.lastIndexOf('.'), at.lastIndexOf('['), 0)
      at = at.slice(0, around)
    }
    return where === '' ? undefined : lines.get(at)
  }
  return {
    file,
    problems: reader.problems.map((problem) => ({
      ...problem,
      line: lineOf(problem.where),
    })),
    places: reader.places,
    lineOf,
  }
}
