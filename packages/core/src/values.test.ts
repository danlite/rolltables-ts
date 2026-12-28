import {describe, expect, test} from 'vitest'
import type {GenerateStep, Run, TextStep} from './index.ts'
import {library, rolled, rollT} from './testing.ts'

const lines = (...text: string[]) => text.join('\n')
const temperature = 'scale: [Freezing, Mild, Hot]'
const scales = 'scales: {temperature: ./temperature}'

describe('storing and reading', () => {
  test('sets, adds and subtracts constants, dice and other values', () => {
    const {root} = rollT(
      {
        t: `
do:
  - store: {guests: 2d6, rooms: 4}
  - add: {guests: rooms}
  - subtract: {guests: 1}
  - "[[guests]] guests"`,
      },
      [3, 5],
    ).result
    expect(root.exports).toEqual({guests: 11, rooms: 4})
    expect(root.steps).toMatchObject([
      {address: '#1 > do:store guests', value: 8, dice: {total: 8}},
      {address: '#1 > do:store rooms', value: 4},
      {address: '#1 > do:add guests', name: 'guests', value: 12},
      {address: '#1 > do:subtract guests', value: 11},
      {plain: '11 guests', parts: [{kind: 'value', name: 'guests'}, {}]},
    ])
  })

  test('a row reads what its table’s body stored, and $roll', () => {
    expect(
      rolled(
        {
          t: `
title: T
do: [{store: {coins: 1d4}}]
rows: ["[[coins]] coins on a [[$roll]]", Nothing]`,
        },
        [1, 3],
      ),
    ).toBe('T: 3 coins on a 1')
  })

  test('a missing value is an error where it is read', () => {
    const {result} = rollT({
      t: 'do: ["[[a]]", {add: {a: 1}}, {store: {b: a}}, {store: {a: 1}}, "[[a]]"]',
    })
    expect(result.errors).toEqual([
      '#1 > do:text',
      '#1 > do:add a',
      '#1 > do:store b',
    ])
    expect(result.root.steps).toMatchObject([
      {error: 'There is no value called a here.', plain: '[[a]]'},
      {error: 'There is no value called a here.'},
      {},
      {value: 1},
      {plain: '1'},
    ])
  })

  test('values named like JavaScript’s own are ordinary', () => {
    const {result} = rollT({t: 'do: ["[[constructor]]"]'})
    expect(result.errors).toHaveLength(1)
  })
})

describe('moving values', () => {
  test('a target gets a copy, and only exports come back', () => {
    expect(
      rolled(
        {
          road: `
do:
  - "Sees [[a]]"
  - add: {a: 10}
  - store: {b: 5}`,
          t: `
title: T
do:
  - store: {a: 1}
  - roll: ./road
  - "[[a]]"
  - roll: ./road
    export: {a: b, c: a, d: never}
  - "[[a]] and [[c]]"
  - "[[d]]"`,
        },
        [],
      ),
    ).toBe(
      lines(
        'T',
        '  /road',
        '    Sees 1',
        '  1',
        '  /road',
        '    Sees 1',
        '  5 and 11',
        '  [[d]]',
        '  Error: There is no value called d here.',
      ),
    )
  })

  test('exports pass values up one level at a time', () => {
    const tables = (between: string) => ({
      deep: 'do: [{store: {depth: 3}}]',
      middle: `do: [{roll: ./deep${between}}]`,
      t: 'do: [{roll: ./middle, export: [depth]}, "[[depth]]"]',
    })
    expect(rolled(tables(', export: [depth]'))).toContain('  3')
    expect(rolled(tables(''))).toContain('no value called depth')
  })

  test('values that only came down can’t be exported', () => {
    const {root} = rollT({
      inner: 'inputs: [a]\ndo: [Hello]',
      t: 'do: [{store: {a: 1}}, {roll: ./inner, export: {b: a}}]',
    }).result
    expect(root.exports).toEqual({a: 1})
    expect((root.steps[1] as GenerateStep).runs[0]).toMatchObject({
      inputs: {a: 1},
      exports: {},
    })
  })

  test('$roll is the total after its modifier, past the ends too', () => {
    const tables = {
      road: 'dice: d6\nrows: [1-3|Short, 4-6|Long]',
      t: `
do:
  - roll: ./road
    modifier: 4
    export: {length: $roll}
  - "[[length]]"
  - roll: {do: ["[[$roll]]"]}`,
    }
    const {result} = rollT(tables, [5])
    expect((result.root.steps[1] as TextStep).plain).toBe('9')
    // It is never copied down, and a bundle has none.
    expect(result.errors).toEqual(['#1 > do:inline#1 > do:text'])
  })

  test('options read values', () => {
    const {root} = rollT(
      {
        n: 'dice: d4\nrows: [A, B, C, D]',
        t: `
do:
  - store: {two: 2, three: 3}
  - {roll: ./n, total: two, modifier: 1}
  - {roll: ./n, rollCount: two, ignore: [three]}`,
      },
      [3, 1, 3, 4],
    ).result
    const totals = root.steps
      .filter((step) => step.kind === 'generate')
      .map(({runs}) => runs.map(({total}) => total))
    expect(totals).toEqual([[3], [1, 4]])
  })
})

describe('scales', () => {
  test('store names and show them, using the nearest past the ends', () => {
    expect(
      rolled({
        temperature,
        t: `
title: T
${scales}
do:
  - store: {temperature: Mild}
  - "[[temperature]]"
  - add: {temperature: 5}
  - "[[temperature]]"
  - subtract: {temperature: 20}
  - roll: {do: ["[[temperature]]"]}`,
      }),
    ).toBe(lines('T', '  Mild', '  Hot', '  Freezing'))
  })

  test('a scale’s name wins over a stored value of the same name', () => {
    const {root} = rollT({
      temperature,
      t: `${scales}\ndo: [{store: {Hot: 1}}, {store: {temperature: Hot}}, {store: {other: Hot}}]`,
    }).result
    expect(root.exports).toEqual({Hot: 1, temperature: 3, other: 1})
  })

  test('stores keeps the row hit, before any commands run', () => {
    const {root} = rollT(
      {
        temperature,
        t: `
${scales}
stores: temperature
dice: d6
do: ["It is [[temperature]]"]
rows: [1-2|Freezing, 3-5|Mild, 6|Hot]`,
      },
      [6],
    ).result
    expect(root.exports).toEqual({temperature: 3})
    expect(root.steps).toMatchObject([
      {address: '#1 > do:store temperature', value: 3},
      {plain: 'It is Hot'},
      {plain: 'Hot'},
    ])
  })
})

describe('inputs', () => {
  const traveller = `
title: Traveller
inputs: [temperature, wealth]
${scales}
fallbacks:
  - store: {temperature: 1d3}
  - roll: ./background
    export: [wealth]
do: ["[[temperature]], wealth [[wealth]]"]`
  const background =
    'title: Past\nrows: [{row: Rich, do: [{store: {wealth: 9}}]}]'
  const tables = {temperature, background}

  test('fallbacks fill only what is missing, before anything else', () => {
    const {root} = rollT({...tables, t: traveller}, [2, 1]).result
    expect(root.inputs).toEqual({temperature: 2, wealth: 9})
    expect(root.exports).toEqual({})
    expect(root.fallbacks.map(({address}) => address)).toEqual([
      '#1 > fallback:store temperature',
      '#1 > fallback:/background',
    ])
    expect(rolled({...tables, t: traveller}, [1], {temperature: 3})).toBe(
      lines('Traveller', '  Past: Rich', '  Hot, wealth 9'),
    )
    expect(
      rolled({...tables, t: traveller}, [], {temperature: 3, wealth: 0}),
    ).toBe(lines('Traveller', '  Hot, wealth 0'))
  })

  test('the caller’s context fills them, and with goes first', () => {
    const t = `
title: T
do:
  - store: {wealth: 1, temperature: 1}
  - {roll: ./traveller, with: {temperature: Hot}}
  - "[[temperature]]"`
    expect(rolled({...tables, traveller, t})).toBe(
      lines('T', '  Traveller', '    Hot, wealth 1', '  1'),
    )
  })

  test('are copied down to everything beneath', () => {
    const inner = 'do: ["Inner [[n]]"]'
    const t = 'inputs: [n]\ndo: [{roll: {do: [{roll: ./inner}]}}]'
    expect(rolled({inner, t}, [], {n: 4})).toContain('Inner 4')
  })

  test('nothing to fill one is an error on that run', () => {
    const {result} = rollT({
      needy: 'inputs: [a, b]\nrows: [One]',
      t: 'do: [{roll: ./needy}, After]',
    })
    expect(result.errors).toEqual(['#1 > do:/needy#1'])
    expect((result.root.steps[0] as GenerateStep).runs[0].error).toBe(
      'This needs a and b, which nothing has set.',
    )
    expect(result.root.steps[1]).toMatchObject({plain: 'After'})
  })

  test('a host can only set inputs that exist, to whole numbers', () => {
    const inn = library({t: 'inputs: [a]\ndo: [Hi]'})
    expect(() => inn.run('t', {b: 1})).toThrow('"b" is not an input')
    expect(() => inn.run('t', {a: 1.5})).toThrow('whole number')
  })
})

describe('columns', () => {
  const road = `
title: Road
dice: d100
columns: {region: [Coast, Forest]}
fallbacks: [{store: {region: 1d2}}]
rows:
  - 01-60/01-20|Merchant in the [[region]]
  - 61-100/—|Fisher
  - —/21-100|Woodcutter`

  test('the input picks the column, by its nearest', () => {
    expect(rolled({t: road}, [20], {region: 2})).toBe(
      'Road: Merchant in the Forest',
    )
    expect(rolled({t: road}, [21], {region: 9})).toBe('Road: Woodcutter')
    expect(rolled({t: road}, [61], {region: 0})).toBe('Road: Fisher')
    const {root} = rollT({t: road}, [2, 30]).result
    expect(root).toMatchObject({
      column: 2,
      inputs: {region: 2},
      row: {from: 21, to: 100},
    })
  })

  test('with names a column', () => {
    const t = 'title: T\ndo: [{roll: ./road, with: {region: Forest}}]'
    expect(rolled({road, t}, [90])).toContain('Woodcutter')
  })

  test('with no column and no fallback it is an error', () => {
    const t = 'columns: {region: [A, B]}\ndice: d2\nrows: [1/2|X, 2/1|Y]'
    expect(rolled({t})).toContain('This needs region')
  })
})

test('a deferred roll is left unopened, and rolls nothing', () => {
  const t = `
title: T
do:
  - {roll: ./cave, deferred: true, rollCount: 1d6}
  - After`
  const {result} = rollT({cave: 'title: Cave\nrows: [Dark]', t})
  expect(result.root.steps[0]).toMatchObject({
    unopened: true,
    runs: [],
    target: {path: '/cave', title: 'Cave'},
  })
  expect(rolled({cave: 'title: Cave\nrows: [Dark]', t})).toBe(
    lines('T', '  Cave (not opened)', '  After'),
  )
})

/** Every run in a result, slots aside. */
const runsIn = (run: Run): Run[] => [
  run,
  ...[...run.fallbacks, ...run.steps].flatMap((step) =>
    step.kind === 'generate' ? step.runs.flatMap(runsIn) : [],
  ),
]

/**
 * Made-up stand-ins with the shape of the real tables tried while settling the
 * syntax, each rolled many times to check a rule that has to hold.
 */
describe('values across several tables', () => {
  const RANKS = ['Novice', 'Hand', 'Adept', 'Expert', 'Master']
  const row = (name: string, index: number) =>
    `{row: ${index + 1}|${name}, do: [{store: {rank: ${name}}}]}`
  const guild = {
    rank: `scale: [${RANKS.join(', ')}]`,
    temper: 'scale: [Calm, Wary, Fierce]',
    town: 'scale: [Port, Farm]',
    /** A value moved along its scale after an export. */
    voyage: `
scales: {temper: ./temper}
do:
  - roll:
      rows:
        - {row: Inland, do: [{store: {temper: Calm}}]}
        - {row: At sea, do: [{store: {temper: Wary}}]}
    export: [temper]
  - add: {temper: 1}
  - "One worse: [[temper]]"`,
    /** Two values rolled first that decide rows for each of three guests. */
    inn: `
scales: {town: ./town, temper: ./temper}
do:
  - store: {temper: 1d3}
  - roll:
      stores: town
      rows: [Port, Farm]
    export: [town]
  - roll: ./guest
  - roll: ./guest
    rollCount: 2
    with: {guest: Later}`,
    guest: `
title: Guest
inputs: [town, temper]
columns: {guest: [First, Later]}
fallbacks:
  - store: {town: 1d2, temper: 1d3}
  - store: {guest: First}
do:
  - {roll: {title: From, rows: [Port, Farm]}, total: town}
  - {roll: {title: Mood, rows: [Calm, Wary, Fierce]}, total: temper}
dice: d10
rows:
  - 1-8/1-10|Plain
  - 9-10/—|Heir`,
    /** One kept below another, or set to the lowest. */
    apprentice: `
title: Apprentice
inputs: [masterRank]
scales: {rank: ./rank, masterRank: ./rank}
fallbacks: [{store: {masterRank: 6}}]
do:
  - roll: {rows: [${RANKS.map(row).join(', ')}], dice: d5}
    export: [rank]
  - store: {below: masterRank}
  - subtract: {below: rank}
  - roll:
      rows:
        - {row: 0|Too high, do: [{store: {rank: Novice}}]}
        - 1|Fits
    total: below
    export: [rank]`,
    /** At least as many as the caller says there have to be. */
    keys: `
inputs: [needed]
fallbacks: [{store: {needed: 0}}]
do:
  - store: {keys: 1d3}
  - subtract: {keys: 1}
  - store: {missing: needed}
  - subtract: {missing: keys}
  - roll:
      rows: [0|No, {row: 1|Yes, do: [{store: {keys: 1}}]}]
    total: missing
    export: [keys]`,
    /** Shifted from a parent's value, which is rolled if nobody gives it. */
    chapter: `
inputs: [parentRank]
scales: {rank: ./rank, parentRank: ./rank}
fallbacks:
  - roll: ./apprentice
    export: {parentRank: rank}
do:
  - store: {rank: parentRank}
  - roll:
      title: Shift
      inputs: [rank]
      rows:
        - {row: Fallen, do: [{subtract: {rank: 2}}]}
        - Same
        - {row: Risen, do: [{add: {rank: 1}}]}
    export: [rank]`,
  }
  const tables = library(guild)
  const many = (check: (n: number) => void) => {
    for (let n = 0; n < 500; n++) check(n)
  }
  const roll = (path: string, inputs = {}) => {
    const {result} = tables.run(path, inputs)
    expect(result.errors).toEqual([])
    return result.root
  }
  const text = (run: Run) =>
    run.steps.find((step) => step.kind === 'text' && step.ofRow) as TextStep

  test('an exported value moves along its scale', () =>
    many(() => expect([2, 3]).toContain(roll('voyage').exports.temper)))

  test('values rolled first reach every guest, and only one is an heir', () => {
    let firsts = 0
    many(() => {
      const root = roll('inn')
      const {town, temper} = root.exports
      const guests = runsIn(root).filter(({target}) => target.path === '/guest')
      expect(guests.map(({column}) => column)).toEqual([1, 2, 2])
      for (const guest of guests)
        expect(runsIn(guest).slice(1).map(text)).toMatchObject([
          {plain: ['Port', 'Farm'][town - 1]},
          {plain: ['Calm', 'Wary', 'Fierce'][temper - 1]},
        ])
      expect(guests.slice(1).map((guest) => text(guest).plain)).toEqual([
        'Plain',
        'Plain',
      ])
      if (text(guests[0]).plain === 'Heir') firsts++
    })
    expect(firsts).toBeGreaterThan(0)
  })

  test('an apprentice ranks below the master, or lowest', () =>
    many((n) => {
      const masterRank = 1 + (n % 5)
      const {rank} = roll('apprentice', {masterRank}).exports
      expect(rank < masterRank || rank === 1).toBe(true)
    }))

  test('there are as many keys as are needed', () =>
    many(() => {
      expect(roll('keys', {needed: 1}).exports.keys).toBeGreaterThan(0)
      expect(roll('keys').exports.keys).toBeGreaterThanOrEqual(0)
    }))

  test('a chapter’s rank follows from its parent’s', () =>
    many((n) => {
      const given = n % 2 ? {parentRank: 1 + (n % 5)} : {}
      const root = roll('chapter', given)
      const [shift] = runsIn(root).filter(
        ({target}) => target.title === 'Shift',
      )
      const change = {Fallen: -2, Same: 0, Risen: 1}[text(shift).plain]
      expect(root.exports.rank).toBe(root.inputs.parentRank + change!)
    }))
})
