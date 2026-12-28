/**
 * PROTOTYPE — reads the table language (`docs/table-language.md`) into the
 * model. The first word of a line decides what the line is, and a problem
 * never stops the rest of the file from being read.
 */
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
  Draft,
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

type Line = {
  /** Counted from 1. */
  no: number
  indent: number
  text: string
  blankBefore: number
  children: Line[]
  /** Part of the text of a line above it, not a line in its own right. */
  inText: boolean
}

type Token = {text: string; start: number; end: number}

const PROPERTIES = [
  'title',
  'dice',
  'instructions',
  'choose',
  'inputs',
  'scales',
  'stores',
  'columns',
  'scale',
]
const KEYWORDS = [...PROPERTIES, 'slot', 'fallback', 'roll', 'store']
const OPTIONS = [
  'x',
  '×',
  'unique',
  'deferred',
  'ignore',
  'modifier',
  'total',
  'dice',
  'export',
  'with',
  'title',
]

const firstWord = (text: string): string => text.match(/^\S+/)?.[0] ?? ''
const startsText = (text: string): boolean =>
  text.startsWith('>') || firstWord(text) === 'instructions'
const looksLikePath = (text: string): boolean => /^(\.{1,2}|\$)?\//.test(text)
const looksLikeRow = (word: string): boolean =>
  word === '-' || /^[\d—–]/.test(word) || /^-[/\d]/.test(word)
const isAttachedCount = (text: string): boolean =>
  /^[x×]\S/.test(text) && (isNumber(text.slice(1)) || isDice(text.slice(1)))
const looksLikeCommand = (text: string): boolean =>
  /^(roll\s+(\.{1,2}|\$)?\/|store\s+\S+\s*(=|\+=|-=)|>\s)/.test(text)

const tokenize = (text: string, offset: number): Token[] => {
  const tokens: Token[] = []
  const pattern = /\+=|-=|[=,]|(?:(?![+-]=)[^\s,=])+/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    const start = offset + match.index
    tokens.push({text: match[0], start, end: start + match[0].length})
  }
  return tokens
}

const distance = (a: string, b: string): number => {
  const row = Array.from({length: b.length + 1}, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const current = row[j]
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        previous + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
      previous = current
    }
  }
  return row[b.length]
}

class Parser {
  readonly problems: Problem[] = []

  /** `offset` counts characters into the line's own text. */
  private report(message: string, line: Line, offset = 0): void {
    this.problems.push({
      message,
      line: Math.max(line.no, 1),
      column: line.indent + offset + 1,
    })
  }

  private readonly reportAt = (
    message: string,
    at: {line?: number; column?: number},
  ): void => {
    this.problems.push({message, line: at.line, column: at.column})
  }

  parse(source: string): Loaded {
    const root = this.readLines(source)
    const draft = this.rollable(root.children, {line: 1, column: 1})
    return {file: finish(draft, this.reportAt), problems: this.problems}
  }

  /** Groups lines under the line they are indented beneath. */
  private readLines(source: string): Line {
    const root: Line = {
      no: 0,
      indent: -1,
      text: '',
      blankBefore: 0,
      children: [],
      inText: false,
    }
    const stack = [root]
    let blank = 0

    source.split(/\r?\n/).forEach((raw, index) => {
      if (raw.trim() === '') {
        blank++
        return
      }
      const lead = raw.match(/^[ \t]*/)?.[0] ?? ''
      const line: Line = {
        no: index + 1,
        indent: lead.replace(/\t/g, '  ').length,
        text: raw.slice(lead.length).replace(/\s+$/, ''),
        blankBefore: blank,
        children: [],
        inText: false,
      }

      let depth = stack.length - 1
      while (stack[depth].indent >= line.indent) depth--
      const parent = stack[depth]
      line.inText =
        parent.inText || (parent !== root && startsText(parent.text))

      // A comment is a line of its own. Inside text, "#" is just text.
      if (line.text.startsWith('#') && !line.inText) return

      if (lead.includes('\t'))
        this.report('Indent with spaces, not tabs.', line)
      const sibling = parent.children[0]
      if (sibling && sibling.indent !== line.indent && !line.inText)
        this.report(
          "This line's indentation doesn't line up with the lines above it.",
          line,
        )

      blank = 0
      stack.length = depth + 1
      parent.children.push(line)
      stack.push(line)
    })
    return root
  }

  /** A file, or a table or bundle written in place under `roll`. */
  private rollable(lines: Line[], at: {line: number; column: number}): Draft {
    const draft = emptyDraft(at)
    const seen = new Set<string>()

    for (const line of lines) {
      let word = firstWord(line.text)
      const isRow = !line.text.startsWith('>') && looksLikeRow(word)

      if (isRow) {
        const row = this.row(line, word)
        draft.rows.push(row)
        draft.rowAt.push({line: line.no, column: line.indent + 1})
        continue
      }

      if (word.endsWith(':') && KEYWORDS.includes(word.slice(0, -1))) {
        word = word.slice(0, -1)
        this.report(
          `Write "${word}" without the colon: a keyword is followed by a space.`,
          line,
        )
      }
      const rest = line.text.slice(firstWord(line.text).length).trim()
      const restOffset = line.text.length - rest.length

      if (draft.rows.length) {
        const isCommand =
          line.text.startsWith('>') || word === 'roll' || word === 'store'
        this.report(
          isCommand
            ? "This comes after the table's rows. Indent it to make it part of the row above, or move a command for the whole table above the rows."
            : `"${word}" goes above the table's rows.`,
          line,
        )
      }

      if (line.text.startsWith('>') || word === 'roll' || word === 'store') {
        const command = this.command(line)
        if (command) draft.body.push(command)
        continue
      }

      if (PROPERTIES.includes(word)) {
        if (seen.has(word)) this.report(`"${word}" is given twice.`, line)
        seen.add(word)
        if (word !== 'instructions') this.noChildren(line, word)
        if (rest === '' && word !== 'instructions') {
          this.report(`"${word}" needs something after it.`, line)
          continue
        }
        this.property(draft, word, rest, line, restOffset)
        continue
      }

      if (word === 'slot') {
        const slot = this.slot(line, rest, restOffset)
        if (slot) draft.slots.push(slot)
        continue
      }

      if (word === 'fallback') {
        const fallbackWord = firstWord(rest)
        if (fallbackWord !== 'roll' && fallbackWord !== 'store') {
          this.report(
            'A fallback fills in a missing value, so it is "fallback roll …" or "fallback store …".',
            line,
            restOffset,
          )
          continue
        }
        const command = this.command(line, restOffset)
        if (command && command.type !== 'text') draft.fallbacks.push(command)
        continue
      }

      this.unknown(line, word)
    }
    return draft
  }

  private property(
    draft: Draft,
    word: string,
    rest: string,
    line: Line,
    offset: number,
  ): void {
    const list = (text: string) =>
      text
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item !== '')
    const names = (items: string[]) =>
      items.filter((item) => {
        if (isName(item)) return true
        this.report(
          `"${item}" can't be used as a name. A name starts with a letter, has no spaces, and can't look like dice.`,
          line,
          offset,
        )
        return false
      })

    switch (word) {
      case 'title':
        draft.title = rest
        break
      case 'choose':
        draft.choose = rest
        break
      case 'instructions':
        draft.instructions = this.joinText(line, rest)
        if (draft.instructions === '')
          this.report('"instructions" needs something after it.', line)
        break
      case 'dice': {
        const dice = rest.replace(/\s+/g, '')
        if (isDice(dice)) draft.dice = dice
        else this.report(`Can't read "${rest}" as dice.`, line, offset)
        break
      }
      case 'inputs':
        draft.inputs = names(list(rest))
        break
      case 'stores':
        draft.stores = names([rest])[0]
        break
      case 'scale':
        draft.scale = list(rest)
        break
      case 'scales':
        draft.scales = []
        for (const item of list(rest)) {
          const [name, path] = item.split('=').map((piece) => piece.trim())
          if (isName(name) && path !== undefined && isPath(path))
            draft.scales.push({name, path})
          else
            this.report(
              `Can't read "${item}". Write the value's name, "=", then the path of its scale: temperature = ./temperature.`,
              line,
              offset,
            )
        }
        break
      case 'columns': {
        const equals = rest.indexOf('=')
        const input = equals === -1 ? '' : rest.slice(0, equals).trim()
        const items = equals === -1 ? [] : list(rest.slice(equals + 1))
        if (!isName(input) || items.length === 0) {
          this.report(
            'Write the input that picks the column, "=", then the columns or the path of a scale: columns region = Coast, Forest.',
            line,
            offset,
          )
        } else if (items.length === 1 && looksLikePath(items[0])) {
          if (isPath(items[0])) draft.columns = {input, scale: items[0]}
          else this.report(`Can't read "${items[0]}" as a path.`, line, offset)
        } else {
          draft.columns = {input, names: items}
        }
        break
      }
    }
  }

  private row(line: Line, word: string): Row {
    const row: Row = {body: []}
    if (word !== '-') {
      const ranges = readRanges(word)
      if (typeof ranges === 'string') {
        this.report(
          word.includes('|')
            ? 'A row is its range, a space, then its text, with no "|": 1-4 Clear.'
            : ranges.startsWith("Can't read")
              ? `${ranges} A row without a range starts with "- ".`
              : ranges,
          line,
        )
        row.ranges = []
      } else {
        row.ranges = ranges
      }
    }

    const text = line.text.slice(word.length).trim()
    if (text !== '') {
      const offset = line.text.length - text.length
      row.body.push(this.text(text, line, offset))
    }
    row.body.push(...this.body(line.children))
    return row
  }

  /** A row's commands. */
  private body(lines: Line[]): Command[] {
    const commands: Command[] = []
    for (const line of lines) {
      const word = firstWord(line.text)
      if (line.text.startsWith('>') || word === 'roll' || word === 'store') {
        const command = this.command(line)
        if (command) commands.push(command)
      } else if (looksLikeRow(word)) {
        this.report(
          'A row can\'t hold rows directly. Put them in a table written under "roll".',
          line,
        )
      } else if (KEYWORDS.includes(word.replace(/:$/, ''))) {
        this.report(
          `"${word}" can't go inside a row. A row holds text (>), roll and store.`,
          line,
        )
      } else {
        this.unknown(line, word)
      }
    }
    return commands
  }

  /** `offset` skips a leading `fallback`. */
  private command(line: Line, offset = 0): Command | undefined {
    const text = line.text.slice(offset)
    if (text.startsWith('>')) {
      const first = text.slice(1).trim()
      const joined = this.joinText(line, first)
      if (joined === '') {
        this.report('This text is empty.', line)
        return undefined
      }
      return this.text(joined, line, line.text.length - first.length)
    }

    const word = firstWord(text)
    const after = offset + word.length
    if (word === 'store') {
      this.noChildren(line, 'store')
      return this.store(line, after)
    }

    const {target, options} = this.rollSpec(line, after, 'roll')
    if (!target) return undefined
    const generate: GenerateCommand = {type: 'generate', target, ...options}
    checkGenerate(options, this.reportAt, {
      line: line.no,
      column: line.indent + 1,
    })
    return generate
  }

  private text(text: string, line: Line, offset: number): TextCommand {
    const parts = parseText(text, (message, at) =>
      // Columns are only known on the line the text starts on.
      this.report(
        message,
        line,
        at < line.text.length - offset ? offset + at : 0,
      ),
    )
    return {type: 'text', parts}
  }

  /**
   * Text runs on over the lines indented under it. Lines join with a space,
   * and each blank line between them is a line break.
   */
  private joinText(line: Line, first: string): string {
    let text = first
    const add = (child: Line) => {
      if (looksLikeCommand(child.text))
        this.report(
          'This looks like a command, but it is indented under text, so it would be read as part of that text. Line it up with the text above it.',
          child,
        )
      const gap = child.blankBefore ? '\n'.repeat(child.blankBefore) : ' '
      text = text === '' ? child.text : text + gap + child.text
      child.children.forEach(add)
    }
    line.children.forEach(add)
    return text.trim()
  }

  private noChildren(line: Line, word: string): void {
    const child = line.children[0]
    if (!child) return
    this.report(
      word === 'roll'
        ? 'Nothing goes under a roll that names a path: its options go on the same line.'
        : `Nothing can be indented under "${word}".`,
      child,
    )
  }

  /** What follows `roll`, or the `=` of a slot: a path or lines under it, then options. */
  private rollSpec(
    line: Line,
    offset: number,
    word: 'roll' | 'slot',
  ): {target?: Target; options: GenerateOptions} {
    const tokens = tokenize(line.text.slice(offset), offset)
    let target: Target | undefined

    if (tokens[0] && looksLikePath(tokens[0].text)) {
      const path = tokens.shift() as Token
      if (isPath(path.text)) target = {path: path.text}
      else this.report(`Can't read "${path.text}" as a path.`, line, path.start)
      this.noChildren(line, 'roll')
    } else if (line.children.length === 0) {
      this.report(
        word === 'roll'
          ? '"roll" needs a path (./, ../, $/ or /), or a table or bundle written on the lines indented under it.'
          : 'A slot needs a path (./, ../, $/ or /), or a table written on the lines indented under it.',
        line,
        tokens[0]?.start ?? 0,
      )
    } else {
      const first = line.children[0]
      const draft = this.rollable(line.children, {
        line: first.no,
        column: first.indent + 1,
      })
      const inline = finish(draft, this.reportAt)
      if (inline?.kind === 'scale')
        this.report(
          "A scale can't be rolled. It goes in a file of its own.",
          first,
        )
      else if (inline) target = {inline}
    }

    return {target, options: this.options(tokens, line)}
  }

  private options(tokens: Token[], line: Line): GenerateOptions {
    const options: GenerateOptions = {}
    const seen = new Set<string>()
    let i = 0

    const isOption = (token: Token | undefined) =>
      !!token && (OPTIONS.includes(token.text) || isAttachedCount(token.text))
    /** One word, or several for a scale's value such as "Very hot". */
    const value = (what: string, single = false): Value | undefined => {
      const first = tokens[i]
      if (!first || first.text === ',' || first.text === '=') {
        this.report(
          `${what} needs a value.`,
          line,
          first?.start ?? line.text.length,
        )
        return undefined
      }
      const words = [first.text]
      i++
      while (
        !single &&
        tokens[i] &&
        !/^(,|=|\+=|-=)$/.test(tokens[i].text) &&
        !isOption(tokens[i])
      )
        words.push(tokens[i++].text)
      const read = readValue(words.join(' '))
      if (!read)
        this.report(
          `Can't read "${words.join(' ')}" as a value. A value is a number, dice or a name.`,
          line,
          first.start,
        )
      return read
    }
    const items = (item: () => void) => {
      do item()
      while (tokens[i]?.text === ',' && ++i)
    }

    while (i < tokens.length) {
      const token = tokens[i]
      const name = isAttachedCount(token.text) ? 'x' : token.text
      if (!isOption(token)) {
        this.report(
          `Expected an option here, but found "${token.text}". The options are x2, unique, ignore, modifier, total, dice, export, with, deferred and title.`,
          line,
          token.start,
        )
        break
      }
      const key = name === '×' ? 'x' : name
      if (seen.has(key))
        this.report(`"${token.text}" is given twice.`, line, token.start)
      seen.add(key)

      if (isAttachedCount(token.text)) {
        options.rollCount = readValue(token.text.slice(1))
        i++
        continue
      }
      i++
      switch (name) {
        case 'x':
        case '×':
          options.rollCount = value('The roll count', true)
          break
        case 'unique':
          options.unique = true
          break
        case 'deferred':
          options.deferred = true
          break
        case 'modifier':
          options.modifier = value('modifier', true)
          break
        case 'total':
          options.total = value('total')
          break
        case 'dice': {
          const dice = tokens[i]
          if (dice && isDice(dice.text)) options.dice = dice.text
          else
            this.report(
              `Can't read "${dice?.text ?? ''}" as dice.`,
              line,
              dice?.start ?? token.end,
            )
          i++
          break
        }
        case 'ignore': {
          const ignore: IgnoreItem[] = []
          items(() => {
            const item = tokens[i++]
            if (!item) {
              this.report('ignore needs the totals to skip.', line, token.end)
            } else if (isNumber(item.text)) {
              ignore.push({kind: 'number', value: parseInt(item.text, 10)})
            } else if (isReadableName(item.text)) {
              ignore.push({kind: 'name', name: item.text})
            } else {
              const range = readRange(item.text)
              if (typeof range === 'string')
                this.report(range, line, item.start)
              else ignore.push({kind: 'range', ...range})
            }
          })
          options.ignore = ignore
          break
        }
        case 'export': {
          const exported: {name: string; from: string}[] = []
          items(() => {
            const item = tokens[i++]
            if (!item || !isName(item.text)) {
              this.report(
                'export lists the names to bring up: export temperature, or export roadRoll = $roll to rename one.',
                line,
                item?.start ?? token.end,
              )
              return
            }
            let from = item.text
            if (tokens[i]?.text === '=') {
              const source = tokens[i + 1]
              i += 2
              if (source && isReadableName(source.text)) from = source.text
              else
                this.report(
                  `Can't read "${source?.text ?? ''}" as the name to export.`,
                  line,
                  source?.start ?? item.end,
                )
            }
            exported.push({name: item.text, from})
          })
          options.export = exported
          break
        }
        case 'with': {
          const given: {name: string; value: Value}[] = []
          items(() => {
            const item = tokens[i]
            if (!item || !isName(item.text) || tokens[i + 1]?.text !== '=') {
              this.report(
                'with sets inputs for the roll: with region = Forest.',
                line,
                item?.start ?? token.end,
              )
              i = tokens.length
              return
            }
            i += 2
            const read = value(`"${item.text}"`)
            if (read) given.push({name: item.text, value: read})
          })
          options.with = given
          break
        }
        case 'title': {
          const title = line.text.slice(token.end).trim()
          if (title === '')
            this.report('title needs something after it.', line, token.end)
          else options.title = title
          i = tokens.length
          break
        }
      }
    }
    return options
  }

  private store(line: Line, offset: number): StoreCommand | undefined {
    const tokens = tokenize(line.text.slice(offset), offset)
    const ops: Record<string, StoreCommand['op']> = {
      '=': 'set',
      '+=': 'add',
      '-=': 'subtract',
    }
    const store: StoreCommand = {type: 'store', op: 'set', values: []}
    let i = 0
    let first = true

    while (i < tokens.length || first) {
      const name = tokens[i]
      const op = tokens[i + 1]
      if (!name || !op || !(op.text in ops)) {
        this.report(
          'store sets, adds to or subtracts from a value: store guests = 2d6, store guests += 1, store guests -= 1.',
          line,
          name?.start ?? offset,
        )
        return undefined
      }
      if (name.text.startsWith('$'))
        this.report(
          `Names starting with "$" are reserved, so "${name.text}" can't be stored.`,
          line,
          name.start,
        )
      else if (!isName(name.text))
        this.report(
          `"${name.text}" can't be used as a name. A name starts with a letter, has no spaces, and can't look like dice.`,
          line,
          name.start,
        )
      if (first) store.op = ops[op.text]
      else if (ops[op.text] !== store.op)
        this.report(
          'One store line does one thing: put "=", "+=" and "-=" on separate lines.',
          line,
          op.start,
        )
      first = false

      i += 2
      const start = i
      while (tokens[i] && tokens[i].text !== ',') i++
      const words = tokens.slice(start, i).map((token) => token.text)
      const value = words.length ? readValue(words.join(' ')) : undefined
      if (value) store.values.push({name: name.text, value})
      else
        this.report(
          words.length
            ? `Can't read "${words.join(' ')}" as a value. A value is a number, dice or a name.`
            : `"${name.text}" needs a value.`,
          line,
          tokens[start]?.start ?? op.end,
        )
      if (tokens[i]?.text === ',') {
        i++
        first = false
        if (i >= tokens.length)
          this.report(
            'Nothing follows the last comma.',
            line,
            tokens[i - 1].start,
          )
      }
    }
    return store.values.length ? store : undefined
  }

  private slot(line: Line, rest: string, offset: number): Slot | undefined {
    const equals = rest.indexOf('=')
    const name = equals === -1 ? '' : rest.slice(0, equals).trim()
    if (!/^[A-Za-z][A-Za-z0-9 _'’-]*$/.test(name)) {
      this.report(
        'Write the slot\'s name, "=", then what fills it: slot Animal = ./animal.',
        line,
        offset,
      )
      return undefined
    }
    const {target, options} = this.rollSpec(line, offset + equals + 1, 'slot')
    if (!target) return undefined
    if ('inline' in target && target.inline.kind !== 'table') {
      this.report(
        'A slot is filled from a table, never a bundle.',
        line,
        offset,
      )
      return undefined
    }
    return {name, target, ...options}
  }

  private unknown(line: Line, word: string): void {
    const plural: Record<string, string> = {
      slots: 'Write one "slot Name = ./path" line for each slot.',
      fallbacks:
        'Write one "fallback roll …" or "fallback store …" line for each.',
      rows: 'Rows need no heading: write each one as its range and text.',
      do: 'Commands need no heading: write them above the rows, or indented under a row.',
    }
    const bare = word.replace(/:$/, '')
    if (plural[bare]) return this.report(plural[bare], line)

    const near = KEYWORDS.find(
      (keyword) => distance(bare.toLowerCase(), keyword) <= 2,
    )
    this.report(
      `Can't tell what this line is${near ? `; did you mean "${near}"?` : '.'} A line starts with a range (1-4), "- " for a row without one, ">" for text, or a keyword such as title, dice, roll or store.`,
      line,
    )
  }
}

/** Reads one file written in the table language. */
export const parse = (source: string): Loaded => new Parser().parse(source)
