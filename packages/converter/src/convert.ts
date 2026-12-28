/** Converts v2 table files to v3: the same tables, written the new way. */
import {posix} from 'node:path'
import type {SourceFile} from '@rolltables/core'
import * as YAML from 'yaml'
import {
  findNeeds,
  followV2,
  isTable,
  type Needs,
  PLACEHOLDER,
  type V2Bundle,
  type V2File,
  type V2Link,
} from './values.ts'

/** What the converter can't know from the tables themselves. */
export type Settings = {
  /** The input that picks the column, for each table that has columns. */
  columns: Record<string, string>
  /** Links from inside `within` to these paths are left for a person to open. */
  deferred: {within: string; to: string[]}[]
}

export type Note = {path: string; message: string}

export type Conversion = {
  files: SourceFile[]
  /** How many files are the same in v3. */
  unchanged: number
  /** Where v3 does something other than v2, on purpose. */
  differences: Note[]
  /** What was added that v2 only implied. */
  additions: Note[]
  /** What couldn't be converted. */
  problems: Note[]
}

type Map = YAML.YAMLMap<YAML.Node, YAML.Node | null>

const get = (map: Map, key: string): YAML.Node | undefined =>
  (map.get(key, true) as YAML.Node | undefined) ?? undefined

const pairAt = (map: Map, key: string) =>
  map.items.find((pair) => YAML.isScalar(pair.key) && pair.key.value === key)

const rename = (map: Map, from: string, to: string): void => {
  const pair = pairAt(map, from)
  if (pair) (pair.key as YAML.Scalar).value = to
}

/** What `inputs` and `fallbacks` go above. */
const ABOVE_ROWS = ['dice', 'choose', 'slots', 'do', 'rows']

const MULTIBUNDLE = '.multibundle'

export const convert = (
  sources: SourceFile[],
  settings: Settings,
): Conversion => {
  const conversion: Conversion = {
    files: [],
    unchanged: 0,
    differences: [],
    additions: [],
    problems: [],
  }

  const files: SourceFile[] = []
  for (const source of sources)
    if (source.path.includes(MULTIBUNDLE)) files.push(...splitBundles(source))
    else files.push(source)

  // The plain reading has the same objects at the same places as `docs` will.
  const plain = new Map<string, V2File>()
  for (const {path, text} of files)
    plain.set(pathOf(path), YAML.parse(text) as V2File)
  const needs = findNeeds(plain)
  conversion.problems.push(...needs.problems)

  for (const file of files) {
    const path = pathOf(file.path)
    const text = new FileConverter(
      path,
      file.text,
      plain.get(path)!,
      needs,
      settings,
      conversion,
    ).convert()
    if (text === undefined) conversion.unchanged++
    conversion.files.push({path: file.path, text: text ?? file.text})
  }
  return conversion
}

const pathOf = (file: string): string => `/${file.replace(/\.yml$/, '')}`

/** v3 has no way to hold several bundles in one file, so each gets its own. */
const splitBundles = ({path, text}: SourceFile): SourceFile[] => {
  const {bundles} = YAML.parse(text, {merge: true}) as {
    bundles: Record<string, {relative?: string; bundle: V2Bundle}>
  }
  return Object.entries(bundles).map(([name, {relative, bundle}]) => ({
    path: `${posix.join(posix.dirname(path), relative ?? '', name)}.yml`,
    text: YAML.stringify(bundle),
  }))
}

class FileConverter {
  private readonly doc: YAML.Document
  private readonly done = new Set<YAML.Node>()
  private readonly path: string
  private readonly source: string
  private readonly plain: V2File
  private readonly needs: Needs
  private readonly settings: Settings
  private readonly conversion: Conversion

  constructor(
    path: string,
    source: string,
    plain: V2File,
    needs: Needs,
    settings: Settings,
    conversion: Conversion,
  ) {
    this.path = path
    this.source = source
    this.plain = plain
    this.needs = needs
    this.settings = settings
    this.conversion = conversion
    this.doc = YAML.parseDocument(source)
  }

  /** The converted text, or nothing if the file is fine as it is. */
  convert(): string | undefined {
    const before = JSON.stringify(this.doc.toJS())
    const root = this.doc.contents as Map
    if (isTable(this.plain)) this.table(root)
    else this.bundle(root)
    this.addInputs(root)
    return JSON.stringify(this.doc.toJS()) === before ? undefined : this.print()
  }

  /** Keeps to the file's own style, so that a diff shows what has changed. */
  private print(): string {
    const {source} = this
    const printed = this.doc.toString({
      lineWidth: /^.{100}/m.test(source) ? 0 : 88,
      indentSeq: !/^\w+:.*\n- /m.test(source),
      flowCollectionPadding: false,
    })
    const block = /^instructions: [>|].*\n(?:(?: .*)?\n)*/m
    const instructions = source.match(block)
    const text = instructions
      ? printed.replace(block, () => instructions[0])
      : printed
    if (JSON.stringify(YAML.parse(text)) !== JSON.stringify(this.doc.toJS()))
      throw new Error(`${this.path} came out different from what was meant.`)
    return text
  }

  private note(
    kind: 'differences' | 'additions' | 'problems',
    message: string,
  ) {
    const notes = this.conversion[kind]
    if (!notes.some((one) => one.path === this.path && one.message === message))
      notes.push({path: this.path, message})
  }

  private node(value: unknown, flow = false): YAML.Node {
    const node = this.doc.createNode(value) as YAML.Node
    if (flow && YAML.isCollection(node)) node.flow = true
    return node
  }

  private is(map: Map, key: string, value: boolean): boolean {
    const node = get(map, key)
    return YAML.isScalar(node) && node.value === value
  }

  private resolve(node: unknown): unknown {
    return YAML.isAlias(node) ? node.resolve(this.doc) : node
  }

  /** Puts a key just before the first of those named, or at the end. */
  private insert(map: Map, key: string, value: YAML.Node, before: string[]) {
    const at = map.items.findIndex(
      (pair) =>
        YAML.isScalar(pair.key) && before.includes(String(pair.key.value)),
    )
    const pair = this.doc.createPair(key, value) as YAML.Pair<
      YAML.Node,
      YAML.Node
    >
    map.items.splice(at === -1 ? map.items.length : at, 0, pair)
  }

  private bundle(map: Map): void {
    const steps = get(map, 'tables') as YAML.YAMLSeq
    const plain = (this.plain as V2Bundle).tables
    steps.items.forEach((step, index) =>
      this.link(step as YAML.Node, false, this.needs.exports.get(plain[index])),
    )
    rename(map, 'tables', 'do')
    const extra = get(map, 'extraResults')
    if (extra) {
      steps.items.unshift(this.extraText(extra as YAML.Scalar<string>, []))
      map.delete('extraResults')
    }
  }

  /** `extraResults` never passed its values on, so they are only shown. */
  private extraText(text: YAML.Scalar<string>, slots: string[]): YAML.Scalar {
    text.value = this.text(text.value, slots, new Set()).text
    return text
  }

  private table(map: Map): void {
    if (this.done.has(map)) return
    this.done.add(map)
    const slots = this.slots(map)

    const extra = get(map, 'extraResults')
    if (extra) {
      const texts = this.node([]) as YAML.YAMLSeq
      texts.items.push(this.extraText(extra as YAML.Scalar<string>, slots))
      pairAt(map, 'extraResults')!.value = texts
      rename(map, 'extraResults', 'do')
    }

    const deferred = this.is(map, 'autoEvaluate', false)
    map.delete('autoEvaluate')
    if (this.is(map, 'selectable', true) && !map.has('selectablePrompt'))
      this.note('problems', 'It is selectable, but has no prompt.')
    map.delete('selectable')
    rename(map, 'selectablePrompt', 'choose')
    if (map.has('dimensions')) this.columns(map)

    const rows = get(map, 'rows') as YAML.YAMLSeq
    const converted: YAML.Node[] = []
    let row: {node: YAML.Node; steps: YAML.Node[]} | undefined
    const close = () =>
      row && converted.push(this.row(row.node, row.steps, slots))
    for (const item of rows.items as YAML.Node[]) {
      const value = this.resolve(item)
      if (YAML.isMap(value) && !value.has('range')) {
        // A shared link may already have been converted, from `path` to `roll`.
        const isLink = value.has('path') || value.has('roll')
        const step = isLink
          ? this.link(item, deferred)
          : this.inline(item, value as Map)
        row?.steps.push(step)
        continue
      }
      close()
      row = {node: item, steps: []}
      if (YAML.isMap(value)) {
        const meta = get(value as Map, 'meta') as YAML.YAMLSeq | undefined
        for (const link of (meta?.items ?? []) as YAML.Node[])
          row.steps.push(this.link(link, deferred))
        const text = get(value as Map, 'text') as YAML.Scalar<string>
        text.value = `${(get(value as Map, 'range') as YAML.Scalar).value}|${text.value}`
        text.commentBefore = item.commentBefore ?? text.commentBefore
        row.node = text
      }
    }
    close()
    rows.items = converted
    if (/^1?d100$/.test(String(map.get('dice')))) this.padRanges(rows)
  }

  /** On a d100, `1-5` becomes `01-05`, as most of the tables have it. */
  private padRanges(rows: YAML.YAMLSeq): void {
    for (const item of rows.items) {
      const text = (
        YAML.isMap(item) ? get(item as Map, 'row') : item
      ) as YAML.Scalar<string>
      text.value = text.value.replace(/^[^|]*/, (range) =>
        range.replace(/(?<!\d)[1-9](?!\d)/g, (digit) => {
          this.note('additions', 'Its single digits get a 0, as in 01-05.')
          return `0${digit}`
        }),
      )
    }
  }

  private inline(item: YAML.Node, table: Map): YAML.Node {
    this.table(table)
    const step = this.node({}) as Map
    step.items.push(
      this.doc.createPair('roll', item) as YAML.Pair<YAML.Node, YAML.Node>,
    )
    // The comment belongs above the step, not inside it.
    step.commentBefore = item.commentBefore
    item.commentBefore = undefined
    return step
  }

  private row(node: YAML.Node, steps: YAML.Node[], slots: string[]): YAML.Node {
    const scalar = node as YAML.Scalar<string>
    const reads = this.needs.stored.get(this.path) ?? new Set<string>()
    const {text, stores} = this.text(scalar.value, slots, reads)
    if (steps.length === 0 && stores.length === 0) {
      scalar.value = text
      return scalar
    }

    const row = this.node({}) as Map
    const {commentBefore, spaceBefore} = scalar
    scalar.commentBefore = undefined
    scalar.spaceBefore = undefined
    row.commentBefore = commentBefore
    row.spaceBefore = spaceBefore
    const commands = this.node([]) as YAML.YAMLSeq
    if (stores.length === 0) {
      scalar.value = text
      row.items.push(this.pair('row', scalar))
    } else {
      // A text can only show a value stored before it, so it moves into `do`.
      const bar = this.hasRange(text) ? text.indexOf('|') : -1
      row.items.push(
        this.pair('row', this.node(text.slice(0, Math.max(bar, 0)))),
      )
      const store = this.node({store: Object.fromEntries(stores)}) as Map
      ;(get(store, 'store') as Map).flow = true
      scalar.value = text.slice(bar + 1).trim()
      commands.items.push(store, scalar)
    }
    commands.items.push(...steps)
    row.items.push(this.pair('do', commands))
    return row
  }

  private hasRange(text: string): boolean {
    return /^[\d–—-]+(?:\/[\d–—-]+)*\|/.test(text)
  }

  private pair(key: string, value: YAML.Node) {
    return this.doc.createPair(key, value) as YAML.Pair<YAML.Node, YAML.Node>
  }

  private slots(map: Map): string[] {
    const inputs = get(map, 'inputs') as Map | undefined
    if (!inputs) return []
    rename(map, 'inputs', 'slots')
    return inputs.items.map((pair) => {
      const spec = this.resolve(pair.value) as Map
      this.link(spec, false)
      if (spec.items.length === 1 && !YAML.isAlias(pair.value))
        pair.value = get(spec, 'roll')!
      return String((pair.key as YAML.Scalar).value)
    })
  }

  private columns(map: Map): void {
    const names = get(map, 'dimensions') as YAML.YAMLSeq
    let input = this.settings.columns[this.path]
    if (!input) {
      this.note(
        'problems',
        'Its columns need a name for the input that picks one.',
      )
      input = 'column'
    }
    const columns = this.node({}) as Map
    columns.items.push(this.pair(input, names))
    pairAt(map, 'dimensions')!.value = columns
    rename(map, 'dimensions', 'columns')
    this.insert(
      map,
      'fallbacks',
      this.fallbacks([[input, `1d${names.items.length}`]]),
      ABOVE_ROWS,
    )
    this.note(
      'additions',
      `The input ${input} picks the column; with none given it is random, as in v2.`,
    )
  }

  private fallbacks(values: [string, number | string][]): YAML.Node {
    const list = this.node(
      values.map(([name, value]) => ({store: {[name]: value}})),
    ) as YAML.YAMLSeq<Map>
    for (const item of list.items) (get(item, 'store') as Map).flow = true
    return list
  }

  private addInputs(map: Map): void {
    const inputs = this.needs.inputs.get(this.path)
    if (!inputs) return
    if (map.has('fallbacks'))
      this.note('problems', 'It has both columns and values from its caller.')
    this.insert(map, 'inputs', this.node([...inputs.keys()], true), ABOVE_ROWS)
    this.insert(map, 'fallbacks', this.fallbacks([...inputs]), ABOVE_ROWS)
    for (const [name, fallback] of inputs)
      this.note(
        'additions',
        `The input ${name}, which its caller gives; otherwise ${fallback}, as in v2.`,
      )
  }

  /** Changes a link in place, so that aliases of it change too. */
  private link(
    item: YAML.Node,
    deferred: boolean,
    exports?: ReadonlyMap<string, string>,
  ): YAML.Node {
    const link = this.resolve(item) as Map
    if (this.done.has(link)) return item
    this.done.add(link)

    const path = get(link, 'path') as YAML.Scalar<string>
    const target = followV2(this.path, path.value)
    if (!/^(\.{1,2}|\$)?\//.test(path.value)) path.value = `/${path.value}`
    rename(link, 'path', 'roll')

    link.delete('store')
    if (exports) {
      const same = [...exports].every(([name, from]) => name === from)
      const value = same ? [...exports.keys()] : Object.fromEntries(exports)
      link.add(this.pair('export', this.node(value, true)))
    }
    this.dimension(link, target)

    const rule = this.settings.deferred.some(
      ({within, to}) =>
        this.path.startsWith(`${within}/`) && to.includes(target),
    )
    if (deferred || rule) link.add(this.pair('deferred', this.node(true)))
    if (rule)
      this.note('differences', `The link to ${target} waits to be opened.`)
    return item
  }

  private dimension(link: Map, target: string): void {
    const dimension = (get(link, 'dimension') as YAML.Scalar | undefined)
      ?.value as V2Link['dimension']
    if (dimension === undefined) return
    link.delete('dimension')
    const input = this.settings.columns[target]
    if (!input)
      this.note(
        'problems',
        `It names a column of ${target}, which has no name.`,
      )
    // A value of the input's own name reaches it without being passed.
    else if (dimension !== input)
      link.add(this.pair('with', this.node({[input]: dimension}, true)))
  }

  /** Rewrites placeholders and slots, and lists the values to store first. */
  private text(
    text: string,
    slots: string[],
    reads: ReadonlySet<string>,
  ): {text: string; stores: [string, number | string][]} {
    const stores: [string, number | string][] = []
    // `[[50 percent chance of rain]]` becomes `[[chance of rain (50%)]]`.
    const percents = text.replace(
      /\[\[(\d+) percent ([^[\]]+)\]\]/g,
      (_, chance: string, rest: string) => {
        this.note(
          'differences',
          `The ${chance} percent now comes after its text.`,
        )
        return `[[${rest} (${chance}%)]]`
      },
    )
    let converted = percents.replace(
      PLACEHOLDER,
      (_, key: string, dice: string) => {
        const fixed = /^[+-]?\d+$/.test(dice.trim())
        if (reads.has(key)) {
          if (stores.some(([name]) => name === key))
            this.note('problems', `A row writes ${key} twice.`)
          stores.push([key, fixed ? Number(dice) : dice.trim()])
          return `[[${key}]]`
        }
        return fixed ? String(Number(dice)) : `[[${dice.trim()}]]`
      },
    )
    for (const slot of slots) {
      const used = new RegExp(
        `\\[${slot}((?::c=\\w+)?(?::cbg=\\w+)?)(?::t=([lu]))?(?::\\[(\\d+)\\])?\\]`,
        'g',
      )
      converted = converted.replace(
        used,
        (_, colour: string, letters?: string, index?: string) => {
          if (colour) this.note('differences', 'Its slots lose their colours.')
          return `[${[
            slot,
            index && Number(index) + 1,
            letters && {l: 'lower', u: 'upper'}[letters],
          ]
            .filter(Boolean)
            .join(':')}]`
        },
      )
    }
    return {text: converted, stores}
  }
}
