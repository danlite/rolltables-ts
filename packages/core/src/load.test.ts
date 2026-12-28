import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import {load} from './index.ts'

const files = (tables: Record<string, string>) =>
  Object.entries(tables).map(([path, text]) => ({path: `${path}.yml`, text}))

/** What stops a table being rolled, as `file:line message`. */
const problemsIn = (tables: Record<string, string>): string[] =>
  load(files(tables))
    .problems.filter(({minor}) => !minor)
    .map(({path, line, message}) => `${path}:${line} ${message}`)

/** The problems in one file, called `t`. */
const problems = (text: string): string[] => problemsIn({t: text})

const ROW = 'rows: [Something]'
const TEMPERATURE = 'scale: [Freezing, Very mild, Hot]'

describe('the syntax reference', () => {
  const reference = readFileSync(
    new URL('../../../docs/v3-syntax.md', import.meta.url),
    'utf8',
  )
  const examples = [...reference.matchAll(/```yaml\n([\s\S]*?)```/g)].map(
    // Some examples are only part of a file.
    ([, text]) =>
      text.startsWith('- ')
        ? `do:\n${text}`
        : /^(rows|do|scale):/m.test(text)
          ? text
          : `${text}rows: [Something]`,
  )
  const targets = {
    ...Object.fromEntries(
      [
        'rain-strength',
        'rumour',
        'weather',
        'road',
        'animal',
        'sound',
        'thing',
        'background',
      ].map((path) => [path, ROW]),
    ),
    temperature: 'scale: [Freezing, Mild, Hot]',
  }

  test('has examples', () => expect(examples.length).toBeGreaterThan(7))

  test.each(examples)('example %# loads without a problem', (text) => {
    const library = load(files({...targets, example: text}))
    expect(library.problems).toEqual([])
    if (!text.includes('\nscale:'))
      expect(library.describe('example')).toBeDefined()
  })
})

describe('a library', () => {
  test('lists what can be rolled, but not scales', () => {
    const library = load(
      files({
        'wild/weather': `title: Weather\n${ROW}`,
        inn: 'do: [Welcome]',
        temperature: TEMPERATURE,
      }),
    )
    expect(library.problems).toEqual([])
    expect(library.list()).toEqual([
      {path: '/wild/weather', title: 'Weather', reaches: 0, rolledBy: 0},
      {path: '/inn', title: undefined, reaches: 0, rolledBy: 0},
    ])
  })

  /** Each rollable as `path reaches rolledBy`. */
  const linksIn = (tables: Record<string, string>): string[] => {
    const library = load(files(tables))
    expect(library.problems).toEqual([])
    return library
      .list()
      .map(({path, reaches, rolledBy}) => `${path} ${reaches} ${rolledBy}`)
  }

  test('counts what each rollable reaches, and what rolls it', () => {
    expect(
      linksIn({
        town: 'do: [{roll: ./inn}, {roll: ./weather}, {roll: ./weather}]',
        inn: 'do: [{roll: ./rumour}, {roll: ./weather}]',
        rumour: ROW,
        weather: ROW,
      }),
    ).toEqual(['/town 3 0', '/inn 2 1', '/rumour 0 1', '/weather 0 2'])
  })

  test('counts slots, fallbacks and the links of inline rollables', () => {
    expect(
      linksIn({
        slotted: 'slots: {Animal: ./animal}\nrows: ["A {Animal}"]',
        fallen: `
inputs: [size]
fallbacks:
  - roll: ./size
    export: [size]
do: ['[[size]]']`,
        outer: `
do:
  - roll:
      rows:
        - row: Inside
          do: [{roll: ./animal}]`,
        animal: ROW,
        size: 'rows: [{row: Big, do: [{store: {size: 1}}]}]',
      }),
    ).toEqual([
      '/slotted 1 0',
      '/fallen 1 0',
      '/outer 1 0',
      '/animal 0 2',
      '/size 0 1',
    ])
  })

  test('counts tables that roll each other in a ring once each', () => {
    expect(
      linksIn({
        a: 'rows: [{row: A, do: [{roll: ./b}, {roll: ./a}]}]',
        b: 'rows: [{row: B, do: [{roll: ./a}]}]',
      }),
    ).toEqual(['/a 1 1', '/b 1 1'])
  })

  test('describes a table without rolling it', () => {
    const library = load(
      files({
        'a/traveller': `
title: Traveller
instructions: Roll once a day.
choose: Who is it?
dice: d100
inputs: [temperature, wealth, mood]
scales: {temperature: ../temperature}
columns: {region: [Coast, Forest]}
fallbacks:
  - store: {region: 1d2}
  - roll: ./wealth
    export: [wealth]
rows:
  - 01-60/01-20|Merchant with [[2d6]] coins
  - row: —/21-00|
    do: ["Carrying [[wealth]] logs"]
  - 61-100/—|Fisher`,
        'a/wealth': ROW,
        temperature: TEMPERATURE,
      }),
    )
    expect(library.problems).toEqual([])
    expect(library.describe('/a/traveller')).toEqual({
      path: '/a/traveller',
      title: 'Traveller',
      instructions: 'Roll once a day.',
      choiceHint: 'Who is it?',
      columns: {input: 'region', names: ['Coast', 'Forest']},
      inputs: [
        {name: 'temperature', scale: ['Freezing', 'Very mild', 'Hot']},
        {name: 'wealth', fallback: './wealth'},
        {name: 'mood'},
        {name: 'region', scale: ['Coast', 'Forest'], fallback: '1d2'},
      ],
      rows: [
        {
          ranges: [
            {from: 1, to: 60},
            {from: 1, to: 20},
          ],
          text: 'Merchant with [[2d6]] coins',
        },
        {ranges: [null, {from: 21, to: 100}], text: 'Carrying [[wealth]] logs'},
        {ranges: [{from: 61, to: 100}, null], text: 'Fisher'},
      ],
    })
  })

  test('a row can be a range alone, or blank', () => {
    const library = load(
      files({
        range: 'dice: d3\nrows: [{row: 1, do: [Rain]}, {row: 2-3, do: [Sun]}]',
        blank: 'rows: [Rain, ""]',
        unranged: 'rows: [Rain, {row: "", do: [Sun]}]',
      }),
    )
    expect(library.problems).toEqual([])
    expect(library.describe('range').rows).toEqual([
      {ranges: [{from: 1, to: 1}], text: 'Rain'},
      {ranges: [{from: 2, to: 3}], text: 'Sun'},
    ])
    expect(library.describe('blank').rows?.[1].text).toBe('')
    expect(library.describe('unranged').rows?.[1].text).toBe('Sun')
  })

  test('numbers rows that have no range', () => {
    const {rows} = load(files({t: 'rows: [One, Two]'})).describe('t')
    expect(rows).toEqual([
      {ranges: [{from: 1, to: 1}], text: 'One'},
      {ranges: [{from: 2, to: 2}], text: 'Two'},
    ])
  })

  test('leaves out a broken table and keeps the rest', () => {
    const library = load(
      files({
        broken: `colour: red\n${ROW}`,
        unreadable: 'title: [',
        // Leading to a broken table is not a problem of this one.
        fine: 'do: [{roll: ./broken}, {roll: ./unreadable}]',
      }),
    )
    expect(library.list().map(({path}) => path)).toEqual(['/fine'])
    expect(library.problems.map(({path}) => path)).toEqual([
      'broken.yml',
      'unreadable.yml',
    ])
    expect(() => library.describe('broken')).toThrow('nothing to roll')
    expect(() => library.describe('nowhere')).toThrow('nothing to roll')
  })

  test('reports two files with one path', () => {
    const {problems} = load([
      {path: 't.yml', text: ROW},
      {path: 't.yaml', text: ROW},
    ])
    expect(problems).toEqual([
      {
        path: 't.yaml',
        message: 'Has the same path as t.yml, which is used instead.',
      },
    ])
  })
})

describe('text', () => {
  test('YAML words and brackets are ordinary text', () => {
    const library = load(files({t: 'rows: [No, "[Animal] tracks", "[21]"]'}))
    expect(library.problems).toEqual([])
    expect(library.describe('t').rows?.map(({text}) => text)).toEqual([
      'No',
      '[Animal] tracks',
      '[21]',
    ])
  })

  test('text cut off by " #" is reported, but other comments are not', () => {
    expect(
      problems(`
# A comment of its own
dice: d4 # the usual
rows:
  - 1-2|Fan #1 of the bard
  # Another
  - "3-4|Fan #2" # quoted
  - row: 4|Fan #3`),
    ).toEqual([
      expect.stringMatching(/^t\.yml:5 YAML cut this text off/),
      expect.stringMatching(/^t\.yml:8 YAML cut this text off/),
    ])
  })

  test.each([
    ['3', 'YAML read this as the number 3'],
    ['true', 'YAML read this as true'],
    ['"Guards: [[2d6 rats]]"', `Can't read "[[2d6 rats]]"`],
    ['"[[2d6"', '"[[" has no closing "]]"'],
    ['"[[elf (60%)]], [[orc (41%)]]"', 'add up to 101%'],
    ['Guards: 2 at the gate', 'needs quotes'],
  ])('reports the row %s', (row, message) => {
    expect(problems(`rows:\n  - ${row}`)).toEqual([
      expect.stringContaining(message),
    ])
  })

  test('reports a slot the table does not have, or an unknown option', () => {
    const text = (row: string) => `slots: {Animal: ./a}\nrows: ["${row}"]`
    expect(problemsIn({a: ROW, t: text('[Animal:2:lower]')})).toEqual([])
    expect(problemsIn({a: ROW, t: text('[Anmal]')})).toEqual([
      "t.yml:2 The text uses the slot [Anmal], but the table's slots are Animal.",
    ])
    expect(problemsIn({a: ROW, t: text('[Animal:red]')})[0]).toContain(
      `Can't read ":red"`,
    )
  })
})

describe('rows', () => {
  test.each([
    ['[a|Rain]', `Can't read "a" as a range`],
    ['[4-1|Rain]', 'runs backwards'],
    ['[4+|Rain]', 'only one end'],
    ['[1|Rain, Sun]', 'This row has no range'],
    ['[1/1|Rain]', 'declares no columns'],
    ['[{do: [Rain]}]', 'A row is text'],
    ['[]', 'at least one row'],
    ['Rain', 'Expected a list'],
  ])('reports rows: %s', (rows, message) => {
    expect(problems(`rows: ${rows}`)[0]).toContain(message)
  })

  test.each([
    ['[1|Rain]', 'has 1 range, but the table has 2 columns'],
    ['[—/—|Rain]', 'at least one column'],
    ['[Rain]', 'needs a range for each column'],
  ])('reports rows: %s in a table with columns', (rows, message) => {
    const columns = 'columns: {region: [Coast, Forest]}'
    expect(problems(`${columns}\nrows: ${rows}`)[0]).toContain(message)
  })

  test("reports rows that don't fit columns taken from a scale", () => {
    expect(
      problemsIn({
        temperature: TEMPERATURE,
        t: 'columns: {t: ./temperature}\nrows: [1/1|Rain]',
      }),
    ).toEqual(['t.yml:2 This row has 2 ranges, but the table has 3 columns.'])
  })
})

describe('keys, commands and options', () => {
  test.each([
    [`colour: red\n${ROW}`, 'Unknown key "colour"'],
    ['title: Nothing', 'Nothing to roll'],
    ['dice: d6\ndo: [Hello]', 'dice only applies to a table'],
    [`dice: six\n${ROW}`, `Can't read "six" as dice`],
    ['scale: [Hot]\ndice: d6', 'A scale holds only'],
    ['scale: [Hot, Hot]', 'Hot appears more than once'],
    ['rows: [{row: Rain, roll: ./x}]', 'Unknown key "roll"'],
    ['do: [{roll: ./t, times: 2}]', 'Unknown key "times"'],
    ['do: [{roll: t}]', `Can't read "t" as a path`],
    ['do: [{roll: ./t, add: {a: 1}}]', 'exactly one of roll'],
    ['do: [{store: {d6: 1}}]', `"d6" can't be used as a name`],
    ['do: [{store: {$roll: 1}}]', 'are reserved'],
    ['do: [{store: {a: 1.5}}]', `Can't read 1.5 as a value`],
    ['do: [{store: {a: Very hot}}]', 'a has no scale to look it up in'],
    [
      'do: [{roll: ./t, rollCount: too many}]',
      "can't be a stored value's name",
    ],
    ['do: [{roll: ./t, total: 1, dice: d6}]', "can't be combined with dice"],
    ['do: [{roll: ./t, rollCount: 2, export: [a]}]', "can't export"],
    ['do: [{roll: ./t, deferred: true, export: [a]}]', "can't export"],
    ['do: [{roll: ./t, unique: 1}]', 'Expected true or false'],
    ['do: [{roll: {scale: [Hot]}}]', "A scale can't be rolled"],
    ['do: [{roll: ./t, modifier: 1}]', 'a bundle, which has no dice'],
    [`inputs: [a]\nfallbacks: [Hello]\n${ROW}`, 'is a roll or a store'],
    [`inputs: [a]\nfallbacks: [{add: {a: 1}}]\n${ROW}`, 'nothing to add to'],
    [`inputs: [a]\nfallbacks: [{roll: ./t}]\n${ROW}`, 'needs export'],
    [`inputs: [a]\nfallbacks: [{store: {b: 1}}]\n${ROW}`, "isn't an input"],
    ['a: &a [*a]', 'an alias contains itself'],
    ['title: a\ntitle: b', 'YAML:'],
    ['', 'Expected a table'],
  ])('reports %j', (text, message) => {
    expect(problems(text).join('\n')).toContain(message)
  })

  test('gives the line of each problem, inside inline rollables too', () => {
    expect(
      problems(`
rows:
  - 1|Rain
  - row: 2|Storm
    do:
      - roll:
          title: Damage
          colour: red
          rows:
            - None
            - 3`),
    ).toEqual([
      't.yml:8 Unknown key "colour".',
      expect.stringMatching(/^t\.yml:11 YAML read this as the number 3/),
    ])
  })
})

describe('problems across files', () => {
  test('follows every form of path', () => {
    expect(
      problemsIn({
        'a/b/t': `do: [${['./x', '../y', '$/z', '/w', './../y'].map((path) => `{roll: ${path}}`).join(', ')}]`,
        'a/b/x': ROW,
        'a/y': ROW,
        'a/b/t/z': ROW,
        w: ROW,
      }),
    ).toEqual([])
  })

  test('reports links that lead nowhere, wherever they are', () => {
    expect(
      problemsIn({
        'a/t': `
slots: {Animal: ./one}
inputs: [n]
fallbacks:
  - {roll: ./two, export: [n]}
do:
  - roll: $/three
rows:
  - row: Rain
    do:
      - roll: {do: [{roll: ../four}]}`,
      }),
    ).toEqual([
      'a/t.yml:5 ./two leads nowhere: there is no /a/two.',
      'a/t.yml:7 $/three leads nowhere: there is no /a/t/three.',
      'a/t.yml:2 ./one leads nowhere: there is no /a/one.',
      'a/t.yml:11 ../four leads nowhere: there is no /four.',
    ])
  })

  test('reports a scale where a rollable belongs, and the reverse', () => {
    expect(
      problemsIn({
        temperature: TEMPERATURE,
        inn: 'do: [Welcome]',
        roll: 'do: [{roll: ./temperature}]',
        slot: 'slots: {Inn: ./inn}\nrows: ["[Inn]"]',
        scales: `scales: {a: ./inn, b: ./nowhere}\n${ROW}`,
      }),
    ).toEqual([
      'scales.yml:1 ./inn is a bundle, not a scale.',
      'scales.yml:1 There is no scale at ./nowhere.',
      "roll.yml:1 This leads to a scale, which can't be rolled.",
      'slot.yml:1 A slot is filled from a table, never a bundle.',
    ])
  })

  test('reports with that its target has no use for', () => {
    const target = `inputs: [wealth]\nscales: {wealth: ./temperature}\ncolumns: {region: [Coast]}\nrows: [1|Rain]`
    const sets = (values: string) =>
      problemsIn({
        temperature: TEMPERATURE,
        target,
        plain: ROW,
        t: `do: [{roll: ./target, with: ${values}}]`,
      })
    expect(sets('{wealth: Very mild, region: Coast}')).toEqual([])
    expect(sets('{welth: 1}')).toEqual([
      't.yml:1 with sets welth, but its target only takes wealth, region.',
    ])
    expect(sets('{wealth: Very cold}')).toEqual([
      `t.yml:1 "Very cold" isn't in the scale of wealth, which has Freezing, Very mild, Hot.`,
    ])
    expect(
      problemsIn({plain: ROW, t: 'do: [{roll: ./plain, with: {a: 1}}]'}),
    ).toEqual(['t.yml:1 with sets a, but its target takes no inputs.'])
  })

  test('reports a name that is neither in the scale nor set by anything', () => {
    const scales = 'scales: {warmth: ./temperature}'
    const stores = (value: string) =>
      problemsIn({
        temperature: TEMPERATURE,
        other: 'do: [{store: {elsewhere: 1}}]',
        t: `${scales}\ndo: [{store: {warmth: ${value}}}]`,
      })
    expect(stores('Hot')).toEqual([])
    expect(stores('elsewhere')).toEqual([])
    expect(stores('Hto')).toEqual([
      `t.yml:2 "Hto" isn't in the scale of warmth, which has Freezing, Very mild, Hot.`,
    ])
  })

  test('dice too big to work with are a problem, and the rest still load', () => {
    expect(
      problemsIn({plain: ROW, t: 'dice: d1000000000\nrows: [1|A]'}),
    ).toEqual([expect.stringContaining(`Can't read "d1000000000" as dice`)])
  })

  test("reports stores rows that don't match the scale", () => {
    expect(
      problemsIn({
        temperature: TEMPERATURE,
        t: `
scales: {temperature: ./temperature}
stores: temperature
rows:
  - Freezing
  - Tepid`,
        none: `stores: temperature\n${ROW}`,
      }),
    ).toEqual([
      `t.yml:6 "Tepid" isn't in the scale of temperature, which has Freezing, Very mild, Hot.`,
      'none.yml:1 stores names temperature, which has no scale here.',
    ])
  })

  test("a file's scales cover the tables written inside it", () => {
    expect(
      problemsIn({
        temperature: TEMPERATURE,
        t: `
scales: {temperature: ./temperature}
do:
  - roll:
      stores: temperature
      rows: [Freezing, Hot]
  - store: {temperature: Very mild}`,
      }),
    ).toEqual([])
  })
})
