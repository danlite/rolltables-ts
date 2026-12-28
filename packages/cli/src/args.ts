export type Args = {
  command?: string
  table?: string
  root?: string
  /** Values for the table's inputs, as written. */
  inputs: Record<string, string>
}

export const USAGE = `Usage:
  roll [table]    Roll a table once, or search for one
  check           List every problem in the tables

  --root=folder   Use the tables in another folder
  --climate=Hot   Set one of the table's inputs, whatever its name`

/** Throws for anything it doesn't know, with a message to show. */
export const parseArgs = (argv: string[]): Args => {
  const args: Args = {inputs: {}}
  const words: string[] = []
  for (const arg of argv) {
    if (!arg.startsWith('--')) {
      words.push(arg)
      continue
    }
    const [, name, value] = arg.match(/^--([^=]+)(?:=(.*))?$/s) ?? []
    if (!name || !value)
      throw new Error(`${arg} needs a value, as in ${arg.split('=')[0]}=3.`)
    if (name === 'root') args.root = value
    else args.inputs[name] = value
  }
  if (words.length > 2)
    throw new Error(`Expected one table, but got ${words.slice(1).join(' ')}.`)
  ;[args.command, args.table] = words
  if (Object.keys(args.inputs).length && args.table === undefined)
    throw new Error('Only roll with a table takes inputs.')
  return args
}
