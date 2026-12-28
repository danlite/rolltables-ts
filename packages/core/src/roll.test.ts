import {describe, expect, test} from 'vitest'
import {type GenerateStep, load, outline, type TextStep} from './index.ts'
import {falling, library, rolled, rollT} from './testing.ts'

const lines = (...text: string[]) => text.join('\n')

describe('picking a row', () => {
  const weather = `
title: Weather
dice: d10
rows:
  - 1-4|Clear
  - 5-8|Rain
  - 9-10|Storm`

  test('rolls the dice and takes the row they land on', () => {
    expect(rolled({t: weather}, [4])).toBe('Weather: Clear')
    expect(rolled({t: weather}, [5])).toBe('Weather: Rain')
    const {root, errors} = rollT({t: weather}, [9]).result
    expect(errors).toEqual([])
    expect(root).toMatchObject({
      address: '#1',
      number: 1,
      target: {path: '/t', title: 'Weather'},
      state: 'rolled',
      total: 9,
      row: {from: 9, to: 10},
      dice: {
        formula: 'd10',
        total: 9,
        groups: [{sides: 10, rolls: [{value: 9}], multiplier: 1}],
      },
      steps: [{address: '#1 > 9-10:text', kind: 'text', plain: 'Storm'}],
    })
  })

  test('rolls one die across rows without ranges', () => {
    expect(rolled({t: 'rows: [One, Two, Three]'}, [3])).toBe('/t: Three')
  })

  test('takes the first or last row past either end', () => {
    const link = (options: string) => ({
      w: weather,
      t: `do: [{roll: ./w, ${options}}]`,
    })
    expect(rolled(link('total: 0'))).toContain('Clear')
    expect(rolled(link('total: 99'))).toContain('Storm')
    expect(rolled(link('total: 4, modifier: 1'))).toContain('Rain')
    expect(rolled(link('modifier: -20'), [10])).toContain('Clear')
  })

  test('a total in a gap is an error, and the rest still rolls', () => {
    const {result} = rollT(
      {
        gap: 'dice: d6\nrows: [1-2|Low, 5-6|High]',
        t: 'do: [{roll: ./gap}, {roll: ./gap}, After]',
      },
      [3, 6],
    )
    expect(result.errors).toEqual(['#1 > do:/gap#1'])
    expect((result.root.steps[0] as GenerateStep).runs[0]).toMatchObject({
      total: 3,
      error: 'No row covers 3.',
      steps: [],
    })
    expect(result.root.steps).toHaveLength(3)
  })

  test('ranges without dice need a total', () => {
    const tables = {yes: 'rows: [0|No, 1|Yes]', t: 'do: [{roll: ./yes}]'}
    expect(rolled(tables)).toContain('Error: This table has no dice')
    const total = {...tables, t: 'do: [{roll: ./yes, total: 1}]'}
    expect(rolled(total)).toContain('/yes: Yes')
  })
})

describe('dice', () => {
  const total = (formula: string, faces: number[]): string =>
    rolled({t: `do: ["[[${formula}]]"]`}, faces)
      .split('\n')[1]
      .trim()

  test.each([
    ['2d6+1', [3, 4], '8'],
    ['d12+d8', [10, 5], '15'],
    ['10-2d4', [3, 4], '3'],
    ['2d10*25', [3, 4], '175'],
    ['d8-d6*10', [5, 2], '-15'],
    ['4d6k3', [1, 6, 3, 4], '13'],
    ['4d6d3', [1, 6, 3, 4], '6'],
    ['2d6kl1', [5, 2], '2'],
    ['3d6dh1', [5, 2, 5], '7'],
    ['max(0, 1d10-5)', [2], '0'],
    ['max(0,1d10-5)', [9], '4'],
    ['max(1d10-5, 1)', [2], '1'],
  ])('%s with %j is %s', (formula, faces, expected) => {
    expect(total(formula, faces)).toBe(expected)
  })

  test('says which dice were dropped', () => {
    const {root} = rollT({t: 'do: ["[[3d6k2]]"]'}, [4, 1, 2]).result
    expect((root.steps[0] as TextStep).parts).toEqual([
      {
        kind: 'dice',
        formula: '3d6k2',
        total: 6,
        groups: [
          {
            sides: 6,
            multiplier: 1,
            rolls: [{value: 4}, {value: 1, dropped: true}, {value: 2}],
          },
        ],
      },
    ])
  })

  test.each(['0d6', 'd0', '4d6d4', 'max(0,3)', 'max(d6,d8)', '2d6d6d6'])(
    '%s is not dice',
    (formula) => {
      expect(() => library({t: `do: ["[[${formula}]]"]`})).toThrow("Can't read")
    },
  )

  test('rolls real dice when none are given', () => {
    const weather = library({t: 'rows: [One, Two, Three]'})
    const totals = new Set(
      Array.from({length: 200}, () => weather.run('t').result.root.total),
    )
    expect([...totals].sort()).toEqual([1, 2, 3])
  })
})

describe('rolling other tables', () => {
  const animal = 'title: Animal\ndice: d6\nrows: [1-3|Fox, 4|Owl, 5-6|Hare]'

  test('runs a body in order and nests what it rolls', () => {
    expect(
      rolled(
        {
          animal,
          t: `
title: Forest
do: [Always shown]
rows:
  - Empty
  - row: 'Tracks: [[2d6]] prints'
    do:
      - roll: ./animal
      - They lead north.
      - roll:
          title: Age
          rows: [Fresh, Old]
      - roll: {do: [Nothing else]}`,
        },
        [2, 3, 3, 4, 1],
      ),
    ).toBe(
      lines(
        'Forest: Tracks: 6 prints',
        '  Always shown',
        '  Animal: Owl',
        '  They lead north.',
        '  Age: Fresh',
        '  Nothing else',
      ),
    )
  })

  test('names steps by what they are, numbering only those alike', () => {
    const {root} = rollT(
      {
        animal,
        t: `do: [One, {roll: ./animal, rollCount: 2}, Two, {roll: {do: [In]}}, {roll: ./animal}]`,
      },
      [1, 2, 3],
    ).result
    expect(root.steps.map(({address}) => address)).toEqual([
      '#1 > do:text',
      '#1 > do:/animal',
      '#1 > do:text 2',
      '#1 > do:inline',
      '#1 > do:/animal 2',
    ])
    const {runs} = root.steps[1] as GenerateStep
    expect(runs.map(({address, number}) => [address, number])).toEqual([
      ['#1 > do:/animal#1', 1],
      ['#1 > do:/animal#2', 2],
    ])
    expect(runs[1].steps[0].address).toBe('#1 > do:/animal#2 > 1-3:text')
  })

  test('roll count: nothing at 0, dice allowed, an error below 0', () => {
    const count = (rollCount: string) => ({
      animal,
      t: `title: T\ndo: [{roll: ./animal, rollCount: ${rollCount}}]`,
    })
    expect(rolled(count('0'))).toBe('T')
    expect(rolled(count('1d4'), [2, 1, 4])).toBe(
      lines('T', '  Animal: Fox', '  Animal: Owl'),
    )
    expect(rolled(count('-1'))).toContain("Error: It can't be rolled -1 times.")
  })

  test('dice and title replace the target’s own', () => {
    expect(
      rolled(
        {animal, t: 'title: T\ndo: [{roll: ./animal, dice: d4, title: Pet}]'},
        [4],
      ),
    ).toBe(lines('T', '  Pet: Owl'))
  })

  test('ignore skips totals, after the modifier', () => {
    const {root} = rollT(
      {animal, t: 'do: [{roll: ./animal, modifier: 1, ignore: [2, 4-5]}]'},
      [1, 3, 4, 5],
    ).result
    // Only the roll that counted is kept.
    expect((root.steps[0] as GenerateStep).runs).toMatchObject([
      {total: 6, modifier: 1, dice: {total: 5}},
    ])
  })

  test('unique skips every total of a row already hit', () => {
    const tables = {
      animal,
      t: 'title: T\ndo: [{roll: ./animal, rollCount: 3, unique: true}]',
    }
    expect(rolled(tables, [1, 3, 2, 5, 6, 4])).toBe(
      lines('T', '  Animal: Fox', '  Animal: Hare', '  Animal: Owl'),
    )
  })

  test('nothing left to roll is an error', () => {
    const roll = (options: string, faces: number[]) =>
      rolled({animal, t: `do: [{roll: ./animal, ${options}}]`}, faces)
    expect(roll('ignore: [1-6]', [])).toContain('nothing left to roll')
    expect(roll('rollCount: 4, unique: true', [1, 4, 5])).toContain(
      'nothing left to roll',
    )
  })

  test('rolling a table with problems is an error at that step', () => {
    const tables = [
      {path: 'broken.yml', text: 'rows: [3]'},
      {path: 't.yml', text: 'do: [{roll: ./broken}, After]'},
    ]
    const {result} = load(tables).run('t')
    expect(result.errors).toEqual(['#1 > do:/broken'])
    expect(outline(result)).toBe(
      lines(
        '/t',
        "  Error: /broken has problems, so it can't be rolled.",
        '  After',
      ),
    )
  })

  test('stops 50 rolls deep, with the error where it stopped', () => {
    const {result} = rollT({t: 'do: [{roll: ./t}, After]'})
    let deepest = result.root
    let depth = 1
    for (;;) {
      const [inside] = (deepest.steps[0] as GenerateStep).runs
      if (!inside) break
      deepest = inside
      depth++
    }
    expect(depth).toBe(50)
    expect(result.errors).toEqual([deepest.steps[0].address])
    expect(deepest.steps).toMatchObject([
      {error: 'This is 50 rolls deep, so it goes no further.'},
      {plain: 'After'},
    ])
  })

  test('stops a table that multiplies out of hand', () => {
    const {result} = rollT({t: 'do: [{roll: ./t}, {roll: ./t}]'})
    expect(result.errors.length).toBeGreaterThan(0)
  })

  test('an unknown path fails at once', () => {
    expect(() => library({t: 'rows: [One]'}).run('nowhere')).toThrow(
      'nothing to roll at nowhere',
    )
  })
})

describe('text', () => {
  test('percent text is decided by one d100', () => {
    const t = 'title: Elf or orc\nrows: ["[[elf (60%)]], [[orc (30%)]]"]'
    const row = (face: number) => rolled({t}, [1, face]).split(': ')[1]
    expect(row(60)).toBe('*elf (60%)*, orc (30%)')
    expect(row(61)).toBe('elf (60%), *orc (30%)*')
    expect(row(91)).toBe('elf (60%), orc (30%)')
    const [step] = rollT({t}, [1, 61]).result.root.steps
    expect(step).toMatchObject({
      percent: 61,
      parts: [
        {kind: 'percent', text: 'elf', chance: 60, chosen: false},
        {kind: 'prose', text: ', '},
        {kind: 'percent', text: 'orc', chance: 30, chosen: true},
      ],
    })
  })

  const animal = 'rows: [Fox, Owl]'

  test('a slot is rolled once in a run and used again', () => {
    const {result} = rollT(
      {
        animal,
        t: `
slots: {Animal: ./animal}
do: ["Sign of the [Animal]"]
rows: ["The [Animal], [Animal:lower] or [Animal:upper]"]`,
      },
      [1, 2],
    )
    const [body, row] = result.root.steps as TextStep[]
    expect(body.plain).toBe('Sign of the Owl')
    expect(row.plain).toBe('The Owl, owl or OWL')
    expect(body.parts[1]).toMatchObject({
      kind: 'slot',
      name: 'Animal',
      runs: [{address: '#1 > do:text > [Animal]#1', total: 2}],
    })
    expect(row.parts[1]).toMatchObject({runs: []})
  })

  test('a slot can hold several results', () => {
    const slots =
      'slots: {Animal: {roll: ./animal, rollCount: 2, unique: true}}'
    expect(
      rolled(
        {animal, t: `${slots}\nrows: ["[Animal:2:lower] and [Animal:1]"]`},
        [1, 2, 1],
      ),
    ).toBe('/t: fox and Owl')
    expect(
      rolled({animal, t: `${slots}\nrows: ["A [Animal:3]"]`}, [1, 2, 1]),
    ).toBe(
      lines('/t: A [Animal:3]', '  Error: The slot Animal has no result 3.'),
    )
  })

  test('what else a slot rolls is listed beneath the text', () => {
    const tables = {
      sound: 'rows: [Bark, Meow]',
      animal:
        'slots: {Sound: ./sound}\nrows: [{row: Dog, do: ["[Sound]"]}, Cat]',
      name: 'slots: {Animal: ./animal}\nrows: ["Old [Animal]"]',
    }
    const t = 'slots: {Name: ./name}\nrows: ["The [Name] Inn"]'
    expect(rolled({...tables, t}, [1, 1, 1, 1])).toBe(
      lines('/t: The Old Dog Inn', '  Bark'),
    )
    const later = 'slots: {Name: ./name}\ndo: ["The [Name] Inn"]\nrows: [Open]'
    expect(rolled({...tables, t: later}, [1, 1, 1, 1])).toBe(
      lines('/t: Open', '  The Old Dog Inn', '    Bark'),
    )
  })

  test('a slot whose roll fails shows the error', () => {
    const gap = 'dice: d6\nrows: [1-2|Low, 5-6|High]'
    const t = 'slots: {Gap: ./gap}\nrows: ["A [Gap] door"]'
    expect(rolled({gap, t}, [1, 3])).toBe(
      lines('/t: A  door', '  Error: No row covers 3.'),
    )
  })

  test('a slot takes text from slots inside its own table', () => {
    expect(
      rolled(
        {
          animal,
          name: 'slots: {Animal: ./animal}\nrows: ["Old [Animal]"]',
          t: 'slots: {Name: ./name}\nrows: ["The [Name] Inn"]',
        },
        [1, 1, 2],
      ),
    ).toBe('/t: The Old Owl Inn')
  })

  test('text over several lines stays inside its outline', () => {
    expect(rolled({t: 'title: T\ndo: ["One\\nTwo"]'})).toBe(
      lines('T', '  One', '    Two'),
    )
  })
})

test('the dice helper notices a roll nobody expected', () => {
  expect(() => falling()(6)).toThrow('Another d6')
})
