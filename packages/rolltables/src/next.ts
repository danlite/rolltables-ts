/**
 * PROTOTYPE — not part of the library.
 *
 * Explores a command-based model for bundles and rows, as a candidate
 * redesign of the reference/context system: a Bundle (and a Row) is a list
 * of Commands — `generate` (roll a table, `export` values upward), `store`
 * (set/add/subtract a context value), `arbitrary` (emit text) — with a
 * depth-tracking Context. It hard-codes the Perilous Void planet-generation
 * case and prints a run when executed (`npx tsx src/next.ts`).
 *
 * The question it answers: can explicit `export`/`store` commands fix the
 * fact that nested rolls' context never flows up to the row or bundle that
 * triggered them? See TODO.md for the redesign goal and wart list.
 */
import chalk from 'chalk'
import {rollDice} from './dice'
import {parseDice} from './parse'

class Context {
  public $roll?: number
  readonly $identifier: string
  readonly $depth: number

  private context: Record<string, number> = {}
  get(key: string): number {
    return this.context[key]
  }
  getAttr(key: string): number {
    if (!key.startsWith('@')) {
      throw new Error(`Invalid attribute key: ${key}`)
    }
    return this.context[key.slice(1)]
  }
  set(key: string, value: number): void {
    this.context[key] = value
  }

  merge(other: Context): void {
    this.context = {...this.context, ...other.context}
  }

  constructor(identifier: string, context?: Record<string, number>, depth = 0) {
    this.$identifier = identifier
    this.context = context || {}
    this.$depth = depth
  }

  createChild(identifier: string): Context {
    return new Context(identifier, {...this.context}, this.$depth + 1)
  }

  log(...args: any[]): void {
    console.log('-'.repeat(this.$depth * 2) + '>', ...args)
  }
}

type Value = number | string // constant number or key from context

type TableRollOpts = {
  rollCount?: Value
  unique?: boolean
  ignore?: Value[]

  export?: {
    [key: string]: '$roll' | `@${string}`
  }

  // Overrides
  title?: string
  dice?: string
  modifier?: Value
  total?: Value
}

type RollableRef = {path: string}

type TableRollCommand = {
  type: 'generate'
  rollable: RollableRef | Table
  opts: TableRollOpts
}

type MessageCommand = {
  type: 'arbitrary'
  text: string
}

type StoreCommand = {
  type: 'store'
  op: 'set' | 'add' | 'subtract'
  key: string
  value: Value
}

type Command = TableRollCommand | MessageCommand | StoreCommand

type Row = {
  range: [number, number]
  text: string
  commands?: Command[]
}

type Table = {
  identifier: string
  dice: string
  rows: Row[]
}

type Bundle = {
  identifier: string
  commands: Command[]
}

const positionClimateTable: Table = {
  identifier: 'position-climate',
  dice: '1d10',
  rows: [
    {
      range: [1, 2],
      text: 'Close',
      commands: [
        {
          type: 'generate',
          opts: {export: {temp: '@temp'}},
          rollable: {
            identifier: 'climate',
            dice: 'd100',
            rows: [
              {
                range: [1, 10],
                text: 'Temperate',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 3}],
              },
              {
                range: [11, 70],
                text: 'Hot',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 4}],
              },
              {
                range: [71, 100],
                text: 'Superhot',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 5}],
              },
            ],
          },
        },
      ],
    },
    {
      range: [3, 5],
      text: 'Near',
      commands: [
        {
          type: 'generate',
          opts: {export: {temp: '@temp'}},
          rollable: {
            identifier: 'climate',
            dice: 'd100',
            rows: [
              {
                range: [1, 10],
                text: 'Cold',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 2}],
              },
              {
                range: [11, 75],
                text: 'Temperate',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 3}],
              },
              {
                range: [76, 95],
                text: 'Hot',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 4}],
              },
              {
                range: [96, 100],
                text: 'Superhot',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 5}],
              },
            ],
          },
        },
      ],
    },
    {
      range: [6, 8],
      text: 'Far',
      commands: [
        {
          type: 'generate',
          opts: {export: {temp: '@temp'}},
          rollable: {
            identifier: 'climate',
            dice: 'd100',
            rows: [
              {
                range: [1, 20],
                text: 'Supercold',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 1}],
              },
              {
                range: [21, 90],
                text: 'Cold',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 2}],
              },
              {
                range: [91, 100],
                text: 'Temperate',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 3}],
              },
            ],
          },
        },
      ],
    },
    {
      range: [9, 10],
      text: 'Extreme',
      commands: [
        {
          type: 'generate',
          opts: {export: {temp: '@temp'}},
          rollable: {
            identifier: 'climate',
            dice: 'd100',
            rows: [
              {
                range: [1, 90],
                text: 'Supercold',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 1}],
              },
              {
                range: [91, 100],
                text: 'Cold',
                commands: [{type: 'store', op: 'set', key: 'temp', value: 2}],
              },
            ],
          },
        },
      ],
    },
  ],
}

const climateListTable: Table = {
  identifier: 'climate-list',
  dice: 'd5',
  rows: [
    {
      range: [1, 1],
      text: 'Supercold',
    },
    {
      range: [2, 2],
      text: 'Cold',
    },
    {
      range: [3, 3],
      text: 'Temperate',
    },
    {
      range: [4, 4],
      text: 'Hot',
    },
    {
      range: [5, 5],
      text: 'Superhot',
    },
  ],
}

const generatePlanet: Bundle = {
  identifier: 'generate-planet',
  commands: [
    {
      type: 'generate',
      rollable: {path: './position-climate'},
      opts: {export: {temp: '@temp'}},
    },
    {
      type: 'store',
      op: 'add',
      key: 'temp',
      value: 1,
    },
    {
      type: 'generate',
      rollable: {path: './climate-list'},
      opts: {total: '@temp'},
    },
  ],
}

const TABLES = [positionClimateTable, climateListTable]

type TableResult = {
  total: number
  row: Row
  exported: Context
}

function valueInContext(value: Value, context: Context): number {
  if (typeof value === 'number') {
    return value
  }

  if (!value.startsWith('@')) {
    throw new Error(`Invalid value: ${value}`)
  }

  const result = context.getAttr(value)
  if (typeof result !== 'number') {
    console.warn(`Unknown value: ${value} in context`, context)
  }
  return result
}

function rollTable(
  table: Table,
  opts: TableRollOpts,
  context: Context,
): TableResult {
  const total = opts.total
    ? valueInContext(opts.total, context)
    : rollDice(parseDice(table.dice)).total
  const row = table.rows.find(
    (r, idx) =>
      (idx === 0 && r.range[0] > total) ||
      (idx === table.rows.length - 1 && r.range[1] < total) ||
      (r.range[0] <= total && r.range[1] >= total),
  )

  if (!row) {
    throw new Error(
      `No row found for total: ${total} on table: ${table.identifier}`,
    )
  }

  context.log(
    chalk.red(table.identifier),
    chalk.green(total),
    chalk.blue(row.text),
  )

  let stored: Context = new Context(table.identifier, {$roll: total})
  for (const command of row?.commands || []) {
    switch (command.type) {
      case 'store':
        switch (command.op) {
          case 'set':
            stored.set(command.key, valueInContext(command.value, context))
            break
        }
        break
      case 'generate':
        const table = findTable(command.rollable)
        const result = rollTable(
          table,
          command.opts,
          context.createChild(table.identifier),
        )

        stored.merge(result.exported)
        break
    }
  }

  const exported: Context = new Context(table.identifier)
  for (const [key, value] of Object.entries(opts.export || {})) {
    exported.set(key, valueInContext(value, stored))
  }

  return {total, row, exported}
}

function findTable(tableRef: RollableRef | Table): Table {
  if ('path' in tableRef) {
    const table = TABLES.find((t) => tableRef.path.endsWith(t.identifier))
    if (!table) {
      throw new Error(`Table not found: ${tableRef.path}`)
    }
    return table
  }
  return tableRef
}

function rollBundle(bundle: Bundle, context: Context) {
  context.log(chalk.yellow(bundle.identifier))
  for (const command of bundle.commands) {
    switch (command.type) {
      case 'generate':
        const table = findTable(command.rollable)
        const result = rollTable(
          table,
          command.opts,
          context.createChild(table.identifier),
        )
        context.merge(result.exported)
        break
      case 'store':
        switch (command.op) {
          case 'set':
            context.set(command.key, valueInContext(command.value, context))
            break
          case 'add':
            context.set(
              command.key,
              context.get(command.key) + valueInContext(command.value, context),
            )
            context.log(`${command.key} += ${command.value}`)
            break
          case 'subtract':
            context.set(
              command.key,
              context.get(command.key) - valueInContext(command.value, context),
            )
            break
          default:
            throw new Error(`Unknown store operation: ${command.op}`)
        }
        break
      case 'arbitrary':
        context.log(command.text)
        break
      default:
        throw new Error(`Unknown command: ${command}`)
    }
  }

  return context
}

console.log(rollBundle(generatePlanet, new Context(generatePlanet.identifier)))

// YAML version of the above generatePlanet bundle
/*
title: Generate Planet
commands:
  - table: ./position-climate
    save:
      temp: "@temp"
  - store:
      op: add
      key: temp
      value: 1
  - table: ./climate-list
    opts:
      total: "@temp"
*/
