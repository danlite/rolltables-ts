/**
 * PROTOTYPE — reads v3 YAML (`docs/v3-syntax.md`) into the model, so a file
 * can be rewritten in the table language. It reads what that reference
 * describes and reports anything else.
 */
import * as YAML from 'yaml'
import {
  Command,
  GenerateCommand,
  GenerateOptions,
  IgnoreItem,
  Loaded,
  Problem,
  Row,
  Slot,
  StoreCommand,
  Target,
  TextCommand,
  Value,
} from './model'
import {
  checkGenerate,
  emptyDraft,
  finish,
  isDice,
  isName,
  isNumber,
  isPath,
  isReadableName,
  parseText,
  readRange,
  readRanges,
  readValue,
} from './shared'

export type YamlLoaded = Loaded & {
  /** Comment lines to write above a row, a command, or the file itself. */
  comments: Map<object, string[]>
  /** Things a person converting the file should know, though nothing is wrong. */
  notes: string[]
}

type Dict = Record<string, unknown>

const isDict = (value: unknown): value is Dict =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const FILE_KEYS = [
  'title',
  'dice',
  'instructions',
  'choose',
  'inputs',
  'scales',
  'stores',
  'columns',
  'slots',
  'fallbacks',
  'do',
  'rows',
  'scale',
]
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

class Reader {
  readonly problems: Problem[] = []
  /** Rows and commands by where they sit, for placing comments. */
  readonly placed: {where: string; node: object}[] = []

  readonly report = (message: string, at: {where?: string}): void => {
    this.problems.push({message, where: at.where || 'the top of the file'})
  }

  private unknownKeys(value: Dict, known: string[], where: string): void {
    for (const key of Object.keys(value))
      if (!known.includes(key))
        this.report(`Unknown key "${key}".`, {where: join(where, key)})
  }

  private string(value: unknown, where: string): string | undefined {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
    // What was written is gone by now: 010 has become 10, and ~ nothing at all.
    this.report(
      typeof value === 'string'
        ? 'Expected text here.'
        : `YAML read this as ${typeof value === 'number' ? 'the number ' : ''}${JSON.stringify(value)}, not as text. Put it in quotes.`,
      {where},
    )
    return undefined
  }

  private name(value: unknown, where: string): string | undefined {
    if (typeof value === 'string' && isName(value.trim())) return value.trim()
    this.report(
      `"${value}" can't be used as a name. A name starts with a letter, has no spaces, and can't look like dice.`,
      {where},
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
        `Can't read "${value}" as a value. A value is a number, dice or a name.`,
        {where},
      )
    return read
  }

  private text(value: string, where: string): TextCommand {
    return {
      type: 'text',
      parts: parseText(value, (message) => this.report(message, {where})),
    }
  }

  file(value: unknown, where: string) {
    const draft = emptyDraft({where})
    if (!isDict(value)) {
      this.report('Expected a table, bundle or scale here.', {where})
      return undefined
    }
    this.unknownKeys(value, FILE_KEYS, where)
    const at = (key: string) => join(where, key)
    const has = (key: string) => value[key] !== undefined

    if (has('title')) draft.title = this.string(value.title, at('title'))
    if (has('choose')) draft.choose = this.string(value.choose, at('choose'))
    if (has('instructions'))
      draft.instructions = this.string(value.instructions, at('instructions'))
    if (has('stores')) draft.stores = this.name(value.stores, at('stores'))
    if (has('dice')) {
      const dice = String(value.dice).replace(/\s+/g, '')
      if (isDice(dice)) draft.dice = dice
      else
        this.report(`Can't read "${value.dice}" as dice.`, {where: at('dice')})
    }
    if (has('inputs'))
      draft.inputs = this.list(value.inputs, at('inputs')).flatMap(
        (item, index) => this.name(item, `${at('inputs')}[${index}]`) ?? [],
      )
    if (has('scale'))
      draft.scale = this.list(value.scale, at('scale')).flatMap(
        (item, index) => this.string(item, `${at('scale')}[${index}]`) ?? [],
      )
    if (has('scales')) {
      draft.scales = []
      for (const [name, path] of this.entries(value.scales, at('scales'))) {
        if (isName(name) && typeof path === 'string' && isPath(path))
          draft.scales.push({name, path})
        else
          this.report("Expected a value's name and the path of its scale.", {
            where: join(at('scales'), name),
          })
      }
    }
    if (has('columns')) {
      const entries = this.entries(value.columns, at('columns'))
      const [input, columns] = entries[0] ?? []
      if (entries.length !== 1 || !isName(input)) {
        this.report(
          'columns names the one input that picks the column, then lists the columns or gives the path of a scale.',
          {where: at('columns')},
        )
      } else if (typeof columns === 'string') {
        if (isPath(columns)) draft.columns = {input, scale: columns}
        else
          this.report(`Can't read "${columns}" as a path.`, {
            where: join(at('columns'), input),
          })
      } else {
        const names = this.list(columns, join(at('columns'), input)).flatMap(
          (item) => this.string(item, join(at('columns'), input)) ?? [],
        )
        if (names.length) draft.columns = {input, names}
      }
    }
    if (has('slots'))
      for (const [name, spec] of this.entries(value.slots, at('slots'))) {
        const slot = this.slot(name, spec, join(at('slots'), name))
        if (slot) draft.slots.push(slot)
      }
    if (has('fallbacks'))
      this.list(value.fallbacks, at('fallbacks')).forEach((item, index) => {
        const itemAt = `${at('fallbacks')}[${index}]`
        const command = this.command(item, itemAt)
        if (command?.type === 'text')
          this.report(
            'A fallback fills in a missing value, so it is a roll or a store.',
            {where: itemAt},
          )
        else if (command) draft.fallbacks.push(command)
      })
    if (has('do'))
      this.list(value.do, at('do')).forEach((item, index) => {
        const command = this.command(item, `${at('do')}[${index}]`)
        if (command) draft.body.push(command)
      })
    if (has('rows'))
      this.list(value.rows, at('rows')).forEach((item, index) => {
        const itemAt = `${at('rows')}[${index}]`
        const row = this.row(item, itemAt)
        if (!row) return
        this.placed.push({where: itemAt, node: row})
        draft.rows.push(row)
        draft.rowAt.push({where: itemAt})
      })

    return finish(draft, this.report)
  }

  private list(value: unknown, where: string): unknown[] {
    if (Array.isArray(value)) return value
    this.report('Expected a list here.', {where})
    return []
  }

  private entries(value: unknown, where: string): [string, unknown][] {
    if (isDict(value)) return Object.entries(value)
    this.report('Expected names and what they stand for here.', {where})
    return []
  }

  private row(value: unknown, where: string): Row | undefined {
    let written: string | undefined
    let commands: unknown[] = []
    if (isDict(value)) {
      this.unknownKeys(value, ['row', 'do'], where)
      if (value.row === undefined) {
        this.report('A row that does more is "row" plus "do".', {where})
        return undefined
      }
      // A range with nothing after it is a row with no text of its own.
      written =
        value.row === null ? '' : this.string(value.row, join(where, 'row'))
      if (value.do !== undefined)
        commands = this.list(value.do, join(where, 'do'))
    } else if (typeof value === 'string') {
      // An empty row is a row all the same.
      written = value
    } else {
      written = this.string(value, where)
    }
    if (written === undefined) return undefined

    const row: Row = {body: []}
    const bar = written.indexOf('|')
    let text = written
    if (bar !== -1) {
      const ranges = readRanges(written.slice(0, bar).trim())
      if (typeof ranges === 'string') {
        this.report(ranges, {where})
        row.ranges = []
      } else {
        row.ranges = ranges
      }
      text = written.slice(bar + 1).trim()
    }
    if (text !== '') row.body.push(this.text(text, where))
    commands.forEach((item, index) => {
      const command = this.command(item, `${join(where, 'do')}[${index}]`)
      if (command) row.body.push(command)
    })
    return row
  }

  private command(value: unknown, where: string): Command | undefined {
    const command = this.readCommand(value, where)
    if (command) this.placed.push({where, node: command})
    return command
  }

  private readCommand(value: unknown, where: string): Command | undefined {
    if (!isDict(value)) {
      const text = this.string(value, where)
      return text === undefined ? undefined : this.text(text, where)
    }

    const kinds = Object.keys(value).filter(
      (key) => key === 'roll' || key in STORES,
    )
    if (kinds.length !== 1) {
      this.report(
        'A command is text, or exactly one of roll, store, add and subtract.',
        {where},
      )
      return undefined
    }
    const kind = kinds[0]

    if (kind in STORES) {
      this.unknownKeys(value, [kind], where)
      const store: StoreCommand = {type: 'store', op: STORES[kind], values: []}
      for (const [name, written] of this.entries(
        value[kind],
        join(where, kind),
      )) {
        const itemAt = join(join(where, kind), name)
        if (name.startsWith('$'))
          this.report(
            `Names starting with "$" are reserved, so "${name}" can't be stored.`,
            {where: itemAt},
          )
        else this.name(name, itemAt)
        const read = this.value(written, itemAt)
        if (read) store.values.push({name, value: read})
      }
      return store.values.length ? store : undefined
    }

    this.unknownKeys(value, ['roll', ...OPTION_KEYS], where)
    const target = this.target(value.roll, join(where, 'roll'))
    const options = this.options(value, where)
    if (!target) return undefined
    const generate: GenerateCommand = {type: 'generate', target, ...options}
    checkGenerate(options, this.report, {where})
    return generate
  }

  private target(value: unknown, where: string): Target | undefined {
    if (typeof value === 'string') {
      if (isPath(value.trim())) return {path: value.trim()}
      this.report(
        `Can't read "${value}" as a path. A path starts with ./, ../, $/ or /.`,
        {where},
      )
      return undefined
    }
    const inline = this.file(value, where)
    if (inline?.kind === 'scale') {
      this.report("A scale can't be rolled. It goes in a file of its own.", {
        where,
      })
      return undefined
    }
    return inline && {inline}
  }

  private slot(name: string, value: unknown, where: string): Slot | undefined {
    if (!/^[A-Za-z][A-Za-z0-9 _'’-]*$/.test(name)) {
      this.report(`"${name}" can't be used as a slot's name.`, {where})
      return undefined
    }
    const spec = isDict(value) && 'roll' in value ? value : {roll: value}
    this.unknownKeys(spec, ['roll', ...OPTION_KEYS], where)
    const target = this.target(spec.roll, join(where, 'roll'))
    if (!target) return undefined
    if ('inline' in target && target.inline.kind !== 'table') {
      this.report('A slot is filled from a table, never a bundle.', {where})
      return undefined
    }
    return {name, target, ...this.options(spec, where)}
  }

  private options(value: Dict, where: string): GenerateOptions {
    const options: GenerateOptions = {}
    const at = (key: string) => join(where, key)
    const has = (key: string) => value[key] !== undefined
    const flag = (key: 'unique' | 'deferred') => {
      if (value[key] === true) options[key] = true
      else if (value[key] !== false)
        this.report(`${key} is true or false.`, {where: at(key)})
    }

    if (has('rollCount'))
      options.rollCount = this.value(value.rollCount, at('rollCount'))
    if (has('unique')) flag('unique')
    if (has('ignore')) {
      const written = Array.isArray(value.ignore)
        ? value.ignore
        : [value.ignore]
      options.ignore = written.flatMap((item): IgnoreItem[] => {
        const text = String(item).trim()
        if (isNumber(text)) return [{kind: 'number', value: parseInt(text, 10)}]
        if (isReadableName(text)) return [{kind: 'name', name: text}]
        const range = readRange(text)
        if (typeof range !== 'string') return [{kind: 'range', ...range}]
        this.report(range, {where: at('ignore')})
        return []
      })
    }
    if (has('modifier'))
      options.modifier = this.value(value.modifier, at('modifier'))
    if (has('total')) options.total = this.value(value.total, at('total'))
    if (has('dice')) {
      if (isDice(String(value.dice))) options.dice = String(value.dice)
      else
        this.report(`Can't read "${value.dice}" as dice.`, {where: at('dice')})
    }
    if (has('title')) options.title = this.string(value.title, at('title'))
    if (has('deferred')) flag('deferred')
    if (has('export')) {
      const written = Array.isArray(value.export)
        ? value.export
        : [value.export]
      options.export = written.flatMap((item) => {
        const pairs: [string, unknown][] = isDict(item)
          ? Object.entries(item)
          : [[String(item), item]]
        return pairs.flatMap(([name, from]) => {
          if (isName(name) && typeof from === 'string' && isReadableName(from))
            return [{name, from}]
          this.report(
            'export lists the names to bring up, or pairs that rename them, new name first.',
            {where: at('export')},
          )
          return []
        })
      })
    }
    if (has('with'))
      options.with = this.entries(value.with, at('with')).flatMap(
        ([name, written]) => {
          const read = this.name(name, join(at('with'), name))
            ? this.value(written, join(at('with'), name))
            : undefined
          return read ? [{name, value: read}] : []
        },
      )

    for (const key of Object.keys(options) as (keyof GenerateOptions)[])
      if (options[key] === undefined) delete options[key]
    return options
  }
}

const join = (where: string, key: string): string =>
  where === '' ? key : `${where}.${key}`

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Every whole-line comment, with the place it was written above. */
const collectComments = (
  node: any,
  where: string,
  found: [string, string][],
) => {
  if (!node || node.type === 'ALIAS') return
  // A comment above a list's first item is held by the list.
  if (node.commentBefore)
    found.push([
      node.type === 'SEQ' ? `${where}[0]` : where,
      node.commentBefore,
    ])
  if (node.comment) found.push([where, node.comment])
  if (!Array.isArray(node.items)) return
  node.items.forEach((item: any, index: number) => {
    if (item?.type === 'PAIR' || item?.type === 'MERGE_PAIR') {
      const child = join(where, String(item.key?.value ?? item.key))
      if (item.commentBefore) found.push([child, item.commentBefore])
      if (item.comment) found.push([child, item.comment])
      collectComments(item.value, child, found)
    } else {
      collectComments(item, `${where}[${index}]`, found)
    }
  })
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Reads one file of v3 YAML. */
export const readYaml = (source: string): YamlLoaded => {
  const reader = new Reader()
  const comments = new Map<object, string[]>()
  const notes: string[] = []
  // The library's types are older than the library, hence the casts.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const doc = YAML.parseDocument(source, {prettyErrors: true} as any)
  const anchors = Object.keys((doc.anchors as any).map ?? {})

  for (const error of doc.errors as any[])
    reader.problems.push({
      message: `YAML: ${error.message}`,
      line: error.linePos?.start.line,
      column: error.linePos?.start.col,
    })
  /* eslint-enable @typescript-eslint/no-explicit-any */
  if (doc.errors.length) return {problems: reader.problems, comments, notes}

  const file = reader.file(doc.toJSON(), '')

  if (anchors.length)
    notes.push(
      `Shares ${anchors.length === 1 ? 'a section' : 'sections'} within the file (${anchors.join(', ')}). The table language has no way to share one, so each use is written out in full.`,
    )

  if (file) {
    const found: [string, string][] = []
    if (doc.commentBefore) found.push(['', doc.commentBefore])
    collectComments(doc.contents, '', found)
    // Each comment goes above the nearest row or command it was written in.
    const placed = [...reader.placed].sort(
      (a, b) => b.where.length - a.where.length,
    )
    const add = (node: object, comment: string) =>
      comments.set(node, [
        ...(comments.get(node) ?? []),
        ...comment.split('\n'),
      ])
    for (const [where, comment] of found) {
      const owner = placed.find(
        (candidate) =>
          where === candidate.where ||
          where.startsWith(`${candidate.where}.`) ||
          where.startsWith(`${candidate.where}[`),
      )
      add(owner?.node ?? file, comment)
    }
    if (doc.comment) add(file, doc.comment)
  }

  return {file, problems: reader.problems, comments, notes}
}
