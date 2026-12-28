import {describe, expect, test} from 'vitest'
import {type Conversion, convert, type Settings} from './convert.ts'

const convertAll = (
  tables: Record<string, string>,
  settings: Partial<Settings> = {},
): Conversion =>
  convert(
    Object.entries(tables).map(([path, text]) => ({path: `${path}.yml`, text})),
    {columns: {}, deferred: [], ...settings},
  )

/** What the table `t` becomes, given the tables around it. */
const converted = (
  tables: Record<string, string>,
  settings?: Partial<Settings>,
): string => {
  const {files, problems} = convertAll(tables, settings)
  expect(problems).toEqual([])
  return files.find(({path}) => path === 't.yml')!.text
}

describe('rows', () => {
  test('a file that is already right is left exactly as it was', () => {
    const t = 'title:   Weather\nrows:\n- Rain   # often\n- "Sun"\n'
    const {files, unchanged} = convertAll({t})
    expect(files[0].text).toBe(t)
    expect(unchanged).toBe(1)
  })

  test('links and inline tables go under the row they follow', () => {
    const t = `rows:
  - Inn
  # The owner's
  - path: ./name
    rollCount: 2
  - title: Beds
    rows:
      - Straw
  - Road
`
    expect(converted({t})).toBe(`rows:
  - row: Inn
    do:
      # The owner's
      - roll: ./name
        rollCount: 2
      - roll:
          title: Beds
          rows:
            - Straw
  - Road
`)
  })

  test('a link used in several places stays shared', () => {
    const t = `rows:
  - Inn
  - &name
    path: ./name
  - Farm
  - *name
`
    expect(converted({t})).toBe(`rows:
  - row: Inn
    do:
      - &name
        roll: ./name
  - row: Farm
    do:
      - *name
`)
  })

  test('d100 ranges get two digits, but 0 is not 00', () => {
    const t = 'dice: d100\nrows:\n  - 0|A\n  - 1-9|B\n  - 10-100|C\n'
    expect(converted({t})).toBe(
      'dice: d100\nrows:\n  - 0|A\n  - 01-09|B\n  - 10-100|C\n',
    )
  })

  test('a percentage goes after its text', () => {
    const t = 'rows:\n  - Hut ([[50 percent chance of rain]])\n'
    expect(converted({t})).toBe('rows:\n  - Hut ([[chance of rain (50%)]])\n')
  })
})

describe('values', () => {
  test('dice nobody reads are only shown', () => {
    const t = 'rows:\n  - "[[@rats:2d6]] rats and [[@cats:1]] cat"\n'
    expect(converted({t})).toBe('rows:\n  - "[[2d6]] rats and 1 cat"\n')
  })

  test('a value the row reads is stored, then shown', () => {
    const t = `dice: d6
rows:
  - 1-6|[[@rats:2d6]] rats
  - path: ./rat
    rollCount: rats
`
    expect(converted({t})).toBe(`dice: d6
rows:
  - row: 1-6
    do:
      - store: {rats: 2d6}
      - "[[rats]] rats"
      - roll: ./rat
        rollCount: rats
`)
  })

  test('a bundle exports what a later step reads', () => {
    const t = `tables:
  - path: ./size
  - path: ./district
    rollCount: extra
`
    const size = 'rows:\n  - Big [[@extra:3]]\n'
    const {files, additions} = convertAll({t, size, district: 'rows: [A]\n'})
    expect(files.map(({text}) => text).slice(0, 2)).toEqual([
      `do:
  - roll: ./size
    export: [extra]
  - roll: ./district
    rollCount: extra
`,
      `rows:
  - row: ""
    do:
      - store: {extra: 3}
      - Big [[extra]]
`,
    ])
    expect(additions).toEqual([])
  })

  test('store becomes export', () => {
    const t = `tables:
  - path: ./a
    store:
      first: $roll
  - path: ./a
    total: first
`
    expect(converted({t, a: 'rows: [A, B]\n'})).toBe(`do:
  - roll: ./a
    export: {first: $roll}
  - roll: ./a
    total: first
`)
  })

  test("a value from the caller is an input, with v2's default", () => {
    const t = `rows:
  - Town
  - path: ./district
    rollCount: extra
  - path: ./home
    modifier: mod
  - path: ./home
    total: given
`
    const home = 'rows:\n  - A\n  - path: ./district\n  - B\n'
    expect(converted({t, home, district: 'rows: [A]\n'})).toMatch(
      `inputs: [extra, mod, given]
fallbacks:
  - store: {extra: 1}
  - store: {mod: 0}
  - store: {given: d2}
rows:
`,
    )
  })

  test('an export that nothing writes is a problem', () => {
    const t = 'tables:\n  - path: ./a\n    store: {n: "@count"}\n'
    expect(convertAll({t, a: 'rows: [A]\n'}).problems).toEqual([
      {
        path: '/a',
        message: 'A bundle takes count from here, but no row writes it.',
      },
    ])
  })
})

describe('values the converter cannot place', () => {
  const messages = (tables: Record<string, string>) =>
    convertAll(tables).problems.map(({message}) => message)
  const size = 'rows:\n  - Big [[@n:3]]\n'

  test('from within another bundle are a problem', () => {
    const inner = 'tables:\n  - path: ./size\n'
    const t = 'tables:\n  - path: ./inner\n  - path: ./size\n    rollCount: n\n'
    expect(messages({t, inner, size})).toEqual([
      'n comes from somewhere within ./inner, which has to export it.',
    ])
  })

  test('that ignore reads are exported, or are a problem', () => {
    const t = 'tables:\n  - path: ./size\n  - path: ./size\n    ignore: n\n'
    expect(messages({t, size})).toEqual([])
    expect(converted({t, size})).toContain('export: [n]')
    expect(messages({t: t.replace(': n', ': m'), size})).toEqual([
      'ignore reads m, which nothing here sets.',
    ])
  })
})

describe('tables', () => {
  test('inputs become slots, counted from 1, without colours', () => {
    const t = `inputs:
  Name:
    path: ./name
    rollCount: 2
  Kind:
    path: ./kind
rows:
  - "[Name:c=red:t=l:[0]] and [Name:[1]], [Kind:t=u]"
`
    expect(converted({t})).toBe(`slots:
  Name:
    roll: ./name
    rollCount: 2
  Kind: ./kind
rows:
  - "[Name:1:lower] and [Name:2], [Kind:upper]"
`)
  })

  test('dimensions become columns, with a name from the settings', () => {
    const t = `dimensions:
  - Town
  - Wild
dice: d6
rows:
  - range: 1-6/1-5
    text: Rat
  - range: —/6
    text: Bear
    meta:
      - path: ./bear
`
    expect(converted({t}, {columns: {'/t': 'place'}})).toBe(`columns:
  place:
    - Town
    - Wild
fallbacks:
  - store: {place: 1d2}
dice: d6
rows:
  - 1-6/1-5|Rat
  - row: —/6|Bear
    do:
      - roll: ./bear
`)
    expect(convertAll({t}).problems).toHaveLength(1)
  })

  test('a chosen dimension is passed on only under another name', () => {
    const wide = 'dimensions: [A, B]\ndice: d4\nrows: []\n'
    const a = 'rows:\n  - "[[@size:1]] [[@other:2]]"\n'
    const t = `tables:
  - path: ./a
  - path: ./wide
    dimension: size
  - path: ./wide
    dimension: other
`
    expect(converted({t, a, wide}, {columns: {'/wide': 'size'}})).toBe(`do:
  - roll: ./a
    export: [size, other]
  - roll: ./wide
  - roll: ./wide
    with: {size: other}
`)
  })

  test('extra results are the first text; a selectable table has a hint', () => {
    const t = `selectable: true
selectablePrompt: Which?
extraResults: "[[@n:2d6]] in all"
rows:
  - A
`
    expect(converted({t})).toBe(`choose: Which?
do:
  - "[[2d6]] in all"
rows:
  - A
`)
  })

  test('links wait when their table did, or when the settings say so', () => {
    const t = 'autoEvaluate: false\nrows:\n  - A\n  - path: ./a\n'
    expect(converted({t})).toContain('deferred: true')

    const {files, differences} = convertAll(
      {'maze/room': 'rows:\n  - Door\n  - path: maze/hall\n'},
      {deferred: [{within: '/maze', to: ['/maze/hall']}]},
    )
    expect(files[0].text).toBe(
      'rows:\n  - row: Door\n    do:\n      - roll: /maze/hall\n        deferred: true\n',
    )
    expect(differences).toHaveLength(1)
  })

  test('a file of many bundles becomes a file for each', () => {
    const many = `template: &all
  tables:
    - path: ./bond
bundles:
  sage:
    relative: ./sage
    bundle:
      <<: *all
`
    const {files} = convertAll({'people/all.multibundle': many})
    expect(files).toEqual([
      {path: 'people/sage/sage.yml', text: 'do:\n  - roll: ./bond\n'},
    ])
  })

  test('instructions keep their line breaks', () => {
    const t = `instructions: >-
  Roll once.
  Then again.
tables:
  - path: ./a
`
    expect(converted({t})).toBe(
      t.replace('tables:', 'do:').replace('path:', 'roll:'),
    )
  })
})
