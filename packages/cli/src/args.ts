export type Args = {command?: string; table?: string; root?: string}

export const USAGE = `Usage:
  roll [table]    Roll a table once, or search for one
  check           List every problem in the tables

  --root=folder   Use the tables in another folder`

/** Throws for anything it doesn't know, with a message to show. */
export const parseArgs = (argv: string[]): Args => {
  const args: Args = {}
  const words: string[] = []
  for (const arg of argv) {
    if (!arg.startsWith('--')) {
      words.push(arg)
      continue
    }
    const [, name, value] = arg.match(/^--([^=]+)(?:=(.*))?$/s) ?? []
    if (name !== 'root') throw new Error(`Unknown option ${arg}.`)
    if (!value) throw new Error('--root needs a folder, as in --root=./tables.')
    args.root = value
  }
  if (words.length > 2)
    throw new Error(`Expected one table, but got ${words.slice(1).join(' ')}.`)
  ;[args.command, args.table] = words
  return args
}
