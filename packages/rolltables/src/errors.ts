import {basename} from 'path'

export interface RollableRefContext {
  // The path exactly as authored, e.g. '../activity' or '$/voidside'.
  requested: string
  // What it resolved to, e.g. '/perilous-void/development/encounter/activity'.
  resolved: string
  // Identifier the ref was resolved against.
  relativeTo?: string
  // File that was looked for on disk, when the resolved path named no rollable.
  filePath?: string
  // Registered rollables whose last segment matches the one that was missed.
  candidates?: string[]
  // Rollables registered underneath the resolved path, when it is a namespace.
  namespaced?: string[]
  // The table the ref was written on, filled in as the error unwinds.
  fromTable?: string
  fromTitle?: string
  // The row the ref hangs off, as `<roll>: <text>`.
  fromRow?: string
  // Extra guidance about why the resolution went where it did.
  hints?: string[]
}

const refStyle = (requested: string): string => {
  if (requested.startsWith('$/')) {
    return 'rooted at the referencing table'
  }
  if (requested.startsWith('.')) {
    return "relative to the referencing table's directory"
  }
  return 'absolute'
}

const field = (label: string, value: string): string =>
  `  ${(label + ' ').padEnd(18, ' ')}${value}`

export class RollableNotFoundError extends Error {
  context: RollableRefContext

  constructor(summary: string, context: RollableRefContext) {
    super(summary)
    this.name = 'RollableNotFoundError'
    this.context = context
    this.message = this.format(summary)
  }

  // Re-render the message with whatever the caller could add on the way up.
  addContext(extra: Partial<RollableRefContext>): RollableNotFoundError {
    this.context = {...this.context, ...extra}
    if (extra.hints) {
      this.context.hints = [...(this.context.hints || []), ...extra.hints]
    }
    this.message = this.format(this.message.split('\n')[0])
    return this
  }

  private format(summary: string): string {
    const c = this.context
    const lines = [summary, '']

    lines.push(field('referenced as', `${c.requested}  (${refStyle(c.requested)})`))
    if (c.fromTable) {
      lines.push(
        field('from table', c.fromTitle ? `${c.fromTable}  "${c.fromTitle}"` : c.fromTable),
      )
    } else if (c.relativeTo) {
      lines.push(field('resolved against', c.relativeTo))
    }
    if (c.fromRow) {
      lines.push(field('from row', c.fromRow))
    }
    lines.push(field('resolved to', c.resolved))
    if (c.filePath) {
      lines.push(field('looked for', c.filePath))
    }
    for (const candidate of c.candidates || []) {
      lines.push(field('did you mean', candidate))
    }
    for (const key of c.namespaced || []) {
      lines.push(field('registered here', key))
    }
    for (const hint of c.hints || []) {
      lines.push('', `  ${hint}`)
    }

    return lines.join('\n')
  }
}

// How many leading path segments two identifiers share.
const sharedDepth = (a: string, b: string): number => {
  const as = a.split('/')
  const bs = b.split('/')
  let i = 0
  while (i < as.length && i < bs.length && as[i] === bs[i]) {
    i++
  }
  return i
}

export const nearMisses = (resolved: string, keys: string[]): string[] =>
  keys
    .filter((k) => k !== resolved && basename(k) === basename(resolved))
    // Nearest neighbour first: a sibling of what was asked for is almost always
    // the intended target, an identically-named table elsewhere almost never is.
    .sort((a, b) => sharedDepth(b, resolved) - sharedDepth(a, resolved))
    .slice(0, 6)
