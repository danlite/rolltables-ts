import {
  type Address,
  type Result,
  rowStep,
  type Run,
  shownText,
  type Step,
} from './result.ts'

/** One line of an outline, in pieces so that a host can style them. */
export type OutlineLine = {
  /** How far in it sits: 0 for the root. */
  depth: number
  kind: 'run' | 'text' | 'unopened' | 'error'
  /** The run or step that the line shows. */
  address: Address
  title?: string
  text?: string
}

const ofRun = (run: Run, depth: number): OutlineLine[] => {
  const head = rowStep(run)
  const title = run.target.title ?? run.target.path
  const text = head && shownText(head)
  const line: OutlineLine = {
    depth,
    kind: 'run',
    address: run.address,
    title,
    text,
  }
  // An inline rollable may have neither; what it rolled then takes its place.
  const shown = Boolean(title || text)
  const inside = shown ? depth + 1 : depth
  const steps = [...run.fallbacks, ...run.steps]
  return [
    ...(shown ? [line] : []),
    ...(run.error ? [errorLine(run, inside)] : []),
    ...steps.flatMap((step) => ofStep(step, inside, step === head)),
  ]
}

const errorLine = (
  {address, error}: Run | Step,
  depth: number,
): OutlineLine => ({depth, kind: 'error', address, text: error})

const ofStep = (step: Step, depth: number, isHead: boolean): OutlineLine[] => {
  const {address} = step
  const error = step.error ? [errorLine(step, depth)] : []
  if (step.kind === 'store') return error
  if (step.kind === 'text')
    return isHead
      ? error
      : [{depth, kind: 'text', address, text: shownText(step)}, ...error]
  if (step.unopened)
    return [
      {
        depth,
        kind: 'unopened',
        address,
        title: step.target.title ?? step.target.path,
      },
    ]
  return [...error, ...step.runs.flatMap((run) => ofRun(run, depth))]
}

export const outlineLines = (result: Result): OutlineLine[] =>
  ofRun(result.root, 0)

/** The words of a line, without its indent. */
export const printLine = ({kind, title, text}: OutlineLine): string =>
  kind === 'unopened'
    ? `${title ?? 'A roll'} (not opened)`
    : kind === 'error'
      ? `Error: ${text}`
      : [title, text].filter(Boolean).join(': ')

/** A result as indented text, plain unless a host prints lines its own way. */
export const outline = (
  result: Result,
  print: (line: OutlineLine) => string = printLine,
): string =>
  outlineLines(result)
    .map((line) => {
      const indent = '  '.repeat(line.depth)
      return indent + print(line).replaceAll('\n', `\n${indent}  `)
    })
    .join('\n')
