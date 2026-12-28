/**
 * PROTOTYPE — writes the model out in the table language. `parse(print(x))`
 * gives `x` back; the converter checks that for every file it writes.
 */
import {
  Bundle,
  Command,
  GenerateOptions,
  Range,
  Row,
  Table,
  TableFile,
  Target,
} from './model'
import {printText, printValue} from './shared'

const WIDTH = 80

/** Comment lines to write above a row, a command, or the file itself. */
export type Comments = Map<object, string[]>

const printComments = (
  node: object,
  comments: Comments,
  indent: string,
): string[] => (comments.get(node) ?? []).map((line) => `${indent}#${line}`)

const pad = (number: number, digits: number): string =>
  String(number).padStart(digits, '0')

const printRange = (range: Range | null, digits: number): string =>
  range === null
    ? '—'
    : range.from === range.to
      ? pad(range.from, digits)
      : `${pad(range.from, digits)}-${pad(range.to, digits)}`

/**
 * Text with line breaks runs on over the lines beneath its first, a blank
 * line for each break. `wrap` also breaks long lines, at single spaces only,
 * so runs of spaces stay intact.
 */
const continued = (
  keyword: string,
  text: string,
  indent: string,
  wrap: boolean,
): string[] => {
  const room = wrap ? WIDTH - indent.length - 2 : Infinity
  const lines: string[] = []
  text.split('\n').forEach((paragraph, index) => {
    if (index > 0) lines.push('')
    let line = ''
    for (const chunk of paragraph.split(/(?<=\S) (?=\S)/)) {
      // The first line also holds the keyword.
      const taken = lines.length === 0 ? keyword.length - 1 : 0
      if (line !== '' && taken + line.length + 1 + chunk.length > room) {
        lines.push(line)
        line = chunk
      } else {
        line = line === '' ? chunk : `${line} ${chunk}`
      }
    }
    if (line !== '') lines.push(line)
  })

  const [first, ...rest] = lines
  return [
    `${indent}${keyword} ${first}`,
    ...rest.map((line) => (line === '' ? '' : `${indent}  ${line}`)),
  ]
}

const printOptions = (options: GenerateOptions): string[] => {
  const words: string[] = []
  if (options.rollCount)
    words.push(
      options.rollCount.kind === 'name'
        ? `x ${options.rollCount.name}`
        : `x${printValue(options.rollCount)}`,
    )
  if (options.unique) words.push('unique')
  if (options.ignore)
    words.push(
      `ignore ${options.ignore
        .map((item) =>
          item.kind === 'range'
            ? printRange(item, 1)
            : item.kind === 'number'
              ? String(item.value)
              : item.name,
        )
        .join(', ')}`,
    )
  if (options.modifier) {
    const {modifier} = options
    words.push(
      `modifier ${modifier.kind === 'number' && modifier.value > 0 ? '+' : ''}${printValue(modifier)}`,
    )
  }
  if (options.total) words.push(`total ${printValue(options.total)}`)
  if (options.dice !== undefined) words.push(`dice ${options.dice}`)
  if (options.deferred) words.push('deferred')
  if (options.export)
    words.push(
      `export ${options.export
        .map(({name, from}) => (name === from ? name : `${name} = ${from}`))
        .join(', ')}`,
    )
  if (options.with)
    words.push(
      `with ${options.with
        .map(({name, value}) => `${name} = ${printValue(value)}`)
        .join(', ')}`,
    )
  if (options.title !== undefined) words.push(`title ${options.title}`)
  return words
}

const printRollSpec = (
  lead: string,
  target: Target,
  options: GenerateOptions,
  indent: string,
  comments: Comments,
): string[] => {
  const words = printOptions(options)
  if ('path' in target)
    return [[indent + lead, target.path, ...words].join(' ')]
  return [
    [indent + lead, ...words].join(' ').trimEnd(),
    ...printRollable(target.inline, `${indent}  `, false, comments),
  ]
}

const printCommand = (
  command: Command,
  indent: string,
  comments: Comments,
  lead = '',
): string[] => [
  ...printComments(command, comments, indent),
  ...printCommandLines(command, indent, comments, lead),
]

const printCommandLines = (
  command: Command,
  indent: string,
  comments: Comments,
  lead: string,
): string[] => {
  switch (command.type) {
    case 'text':
      // Like a row, text stays on one line: the converter doesn't reflow it.
      return continued('>', printText(command.parts), indent, false)
    case 'store': {
      const op = {set: '=', add: '+=', subtract: '-='}[command.op]
      const values = command.values
        .map(({name, value}) => `${name} ${op} ${printValue(value)}`)
        .join(', ')
      return [`${indent}${lead}store ${values}`]
    }
    case 'generate':
      return printRollSpec(
        `${lead}roll`,
        command.target,
        command,
        indent,
        comments,
      )
  }
}

const printRows = (
  rows: Row[],
  indent: string,
  comments: Comments,
): string[] => {
  const highest = Math.max(
    0,
    ...rows.flatMap((row) => (row.ranges ?? []).map((range) => range?.to ?? 0)),
  )
  // Tables that reach 100 are printed the way books print them: 01-10.
  const digits = highest >= 100 ? 2 : 1
  const labels = rows.map((row) =>
    row.ranges
      ? row.ranges.map((range) => printRange(range, digits)).join('/')
      : '-',
  )
  const width = Math.max(...labels.map((label) => label.length))

  return rows.flatMap((row, index) => {
    const [first, ...rest] = row.body
    const label = row.ranges ? labels[index].padEnd(width) : labels[index]
    const line =
      first?.type === 'text'
        ? `${indent}${label}${row.ranges ? '  ' : ' '}${printText(first.parts)}`
        : undefined
    // Text with line breaks can't sit on the row's line, so it goes under it.
    const fits = line !== undefined && !line.includes('\n')
    return [
      ...printComments(row, comments, indent),
      // The first command's comments have nowhere of their own to go.
      ...(fits ? printComments(first, comments, indent) : []),
      fits ? line : indent + labels[index],
      ...(fits ? rest : row.body).flatMap((command) =>
        printCommand(command, `${indent}  `, comments),
      ),
    ]
  })
}

const printRollable = (
  file: Table | Bundle,
  indent: string,
  spaced: boolean,
  comments: Comments,
): string[] => {
  const head: string[] = []
  const line = (text: string) => head.push(indent + text)

  if (file.title !== undefined) line(`title ${file.title}`)
  if (file.kind === 'table') {
    if (file.dice !== undefined) line(`dice ${file.dice}`)
    if (file.choose !== undefined) line(`choose ${file.choose}`)
  }
  if (file.instructions !== undefined)
    head.push(...continued('instructions', file.instructions, indent, true))
  if (file.inputs) line(`inputs ${file.inputs.join(', ')}`)
  if (file.scales)
    line(
      `scales ${file.scales.map(({name, path}) => `${name} = ${path}`).join(', ')}`,
    )
  if (file.kind === 'table') {
    if (file.stores !== undefined) line(`stores ${file.stores}`)
    if (file.columns)
      line(
        `columns ${file.columns.input} = ${'scale' in file.columns ? file.columns.scale : file.columns.names.join(', ')}`,
      )
    for (const {name, target, ...options} of file.slots ?? [])
      head.push(
        ...printRollSpec(`slot ${name} =`, target, options, indent, comments),
      )
  }
  for (const fallback of file.fallbacks ?? [])
    head.push(...printCommand(fallback, indent, comments, 'fallback '))

  const body = (file.body ?? []).flatMap((command) =>
    printCommand(command, indent, comments),
  )
  const rows =
    file.kind === 'table' ? printRows(file.rows, indent, comments) : []

  return [head, body, rows]
    .filter((section) => section.length)
    .flatMap((section, index) =>
      spaced && index > 0 ? ['', ...section] : section,
    )
}

/** One file in the table language, ending with a newline. */
export const print = (
  file: TableFile,
  comments: Comments = new Map(),
): string => {
  const lines =
    file.kind === 'scale'
      ? [
          ...(file.title !== undefined ? [`title ${file.title}`] : []),
          `scale ${file.names.join(', ')}`,
        ]
      : printRollable(file, '', true, comments)
  return `${[...printComments(file, comments, ''), ...lines].join('\n')}\n`
}
