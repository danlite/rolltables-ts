import {describe, expect, test} from 'vitest'
import {
  type Edit,
  type Library,
  outline,
  type Outcome,
  type Saved,
} from './index.ts'
import {falling, library, shown} from './testing.ts'

type Options = Parameters<Library['edit']>[2]

/** Rolls the table `t`, for the test to then change a part at a time. */
const start = (
  tables: Record<string, string>,
  faces: number[],
  options: Options = {},
) => {
  const loaded = library(tables)
  const using = <T>(dice: number[], act: (all: Options) => T): T => {
    const die = falling(...dice)
    const outcome = act({...options, dice: die})
    expect(die.left).toEqual([])
    return outcome
  }
  const first = using(faces, (all) => loaded.run('t', {}, all))
  return {
    loaded,
    first,
    /** Makes a change, checks that it replays the same, and returns it. */
    edit: (saved: Saved, edit: Edit, dice: number[] = []) => {
      const before = structuredClone(saved)
      const edited = using(dice, (all) => loaded.edit(saved, edit, all))
      expect(saved).toEqual(before)
      expectSame(loaded, edited, options)
      return edited
    },
  }
}

/** Replaying gives the same again, without rolling any dice. */
const expectSame = (
  loaded: Library,
  {result, saved, question}: Outcome,
  options: Options = {},
) => {
  // A host may keep it as text.
  const kept = JSON.parse(JSON.stringify(saved)) as Saved
  expect(loaded.replay(kept, {...options, dice: falling()})).toEqual({
    result,
    saved,
    ...(question && {question}),
    fresh: [],
  })
}

const lines = (...text: string[]) => text.join('\n')

/** A climate decides the temperature, which picks the row of another table. */
const WORLD = {
  climate: `
title: Climate
rows:
  - {row: Cold, do: [{store: {temp: 1}}]}
  - {row: Hot, do: [{store: {temp: 3}}]}`,
  life: `
title: Life
rows:
  - {row: Moss, do: [{roll: ./size}]}
  - Deer
  - {row: Lizards, do: [{roll: ./size}]}`,
  size: 'title: Size\nrows: [Small, Large]',
  t: `
title: World
do:
  - {roll: ./climate, export: [temp]}
  - "It is [[temp]] of 3."
  - {roll: ./life, total: temp}`,
}
const CLIMATE = '#1 > do:/climate#1'
const LIFE = '#1 > do:/life#1'

describe('replaying', () => {
  test('gives the same result, with every kind of dice in it', () => {
    const {loaded, first} = start(
      {
        name: 'rows: [Ann, Bob]',
        t: `
inputs: [size]
fallbacks: [{store: {size: 1d4}}]
slots: {Name: ./name}
dice: 2d6k1
do: ["[[1d6]] and [[2d6]]"]
rows:
  - row: 1-6|[Name] is [[tall (50%)]]
    do:
      - store: {n: 1d6+1}
      - {roll: ./name, rollCount: 1d3, dice: d2, unique: true}
      - {roll: ./name, modifier: 1d4}`,
      },
      [4, 2, 5, 6, 1, 1, 2, 50, 3, 2, 1, 2, 1, 1],
    )
    expect(first.result.errors).toEqual([])
    expect(first.fresh).toEqual([
      '#1 > fallback:store size',
      '#1',
      '#1 > do:text > dice',
      '#1 > do:text > dice 2',
      '#1 > 1-6:text > [Name]#1',
      '#1 > 1-6:text > %',
      '#1 > 1-6:store n',
      '#1 > 1-6:/name > rollCount',
      '#1 > 1-6:/name#1',
      '#1 > 1-6:/name#2',
      '#1 > 1-6:/name 2 > modifier',
      '#1 > 1-6:/name 2#1',
    ])
    expectSame(loaded, first)
  })

  test('keeps the inputs a person gave, but not what filled the rest', () => {
    const loaded = library({
      t: `
inputs: [a, b]
fallbacks: [{store: {a: 1, b: 1d6}}]
do: ["[[a]] [[b]]"]`,
    })
    const {saved, result} = loaded.run('t', {a: 5}, {dice: falling(2)})
    expect(saved).toEqual({
      path: '/t',
      inputs: {a: 5},
      recording: {'#1 > fallback:store b': {dice: [2]}},
    })
    expect(outline(result)).toContain('5 2')
  })

  test('of a table that is gone says so', () => {
    const {saved} = library({t: 'rows: [A]'}).run('t')
    expect(library({other: 'rows: [A]'}).replay(saved)).toEqual({
      unavailable: 'There is nothing to roll at /t.',
    })
  })

  test('keeps and reports what changed tables have no place for', () => {
    const {first} = start(WORLD, [1, 2])
    const changed = library({
      ...WORLD,
      t: WORLD.t.replace('{roll: ./life, total: temp}', 'Nothing lives here.'),
    })
    const orphan = {
      address: '#1 > do:/life#1 > 1:/size#1',
      recorded: {dice: [2]},
    }
    const replayed = changed.replay(first.saved, {dice: falling()}) as Outcome
    expect(shown(replayed)).toContain('Nothing lives here.')
    expect(replayed.result.orphans).toEqual([orphan])
    expect(replayed.saved.recording).toEqual(first.saved.recording)

    // An edit elsewhere leaves it alone, and it fits again if the link is back.
    const edited = changed.edit(
      replayed.saved,
      {do: 'reroll', at: CLIMATE},
      {dice: falling(1)},
    )
    expect(edited.result.orphans).toEqual([orphan])
    const back = library(WORLD).replay(edited.saved, {dice: falling()})
    expect((back as Outcome).result).toEqual(first.result)
  })

  test('rolls again what the tables no longer allow, and says so', () => {
    const t = 'dice: d8\nrows: [1-4|A, 5-8|B]'
    const {saved} = library({t}).run('t', {}, {dice: falling(7)})
    const smaller = library({t: 'dice: d6\nrows: [1-4|A, 5-6|B]'})
    const replayed = smaller.replay(saved, {dice: falling(2)}) as Outcome
    expect(shown(replayed)).toBe('/t: A')
    expect(replayed.fresh).toEqual(['#1'])
  })

  test('a pick follows its row to another range, or is reported', () => {
    const {first, edit} = start({t: 'dice: d6\nrows: [1-3|A, 4-6|B]'}, [1])
    const {saved} = edit(first.saved, {
      do: 'pick',
      at: '#1',
      row: {from: 4, to: 6},
      total: 5,
    })
    const wider = library({t: 'dice: d6\nrows: [1-2|A, 3-6|B]'})
    const moved = wider.replay(saved, {dice: falling()}) as Outcome
    expect(moved.result.root).toMatchObject({
      state: 'picked',
      row: {from: 3, to: 6},
    })
    const shorter = library({t: 'dice: d3\nrows: [1-3|A]'})
    const lost = shorter.replay(saved, {dice: falling(2)}) as Outcome
    expect(lost.result.root.state).toBe('rolled')
    expect(lost.result.orphans).toMatchObject([{address: '#1'}])
  })
})

describe('reroll', () => {
  test('changes what is read further down, and nothing else', () => {
    const {first, edit} = start(WORLD, [1, 2])
    expect(shown(first)).toBe(
      lines(
        'World',
        '  Climate: Cold',
        '  It is 1 of 3.',
        '  Life: Moss',
        '    Size: Large',
      ),
    )
    const edited = edit(first.saved, {do: 'reroll', at: CLIMATE}, [2, 1])
    expect(shown(edited)).toBe(
      lines(
        'World',
        '  Climate: Hot',
        '  It is 3 of 3.',
        '  Life: Lizards',
        '    Size: Small',
      ),
    )
    expect(edited.fresh).toEqual([CLIMATE, `${LIFE} > 3:/size#1`])
    // The size of the moss is dropped, not kept as an orphan.
    expect(edited.result.orphans).toEqual([])
    expect(Object.keys(edited.saved.recording)).toHaveLength(2)
  })

  test('rolls everything beneath it again', () => {
    const {first, edit} = start(WORLD, [1, 2])
    expect(edit(first.saved, {do: 'reroll', at: LIFE}, [1]).fresh).toEqual([
      `${LIFE} > 1:/size#1`,
    ])
    expect(edit(first.saved, {do: 'reroll', at: '#1'}, [1, 2]).fresh).toEqual([
      CLIMATE,
      `${LIFE} > 1:/size#1`,
    ])
  })

  test('works on a text, a store and a whole generate', () => {
    const tables = {
      a: 'rows: [A, B, C]',
      t: 'do: [{store: {n: 1d6}}, "[[1d6]]", {roll: ./a, rollCount: 1d2}]',
    }
    const {first, edit} = start(tables, [1, 2, 2, 1, 1])
    const again = (at: string, dice: number[]) =>
      edit(first.saved, {do: 'reroll', at}, dice).fresh
    expect(again('#1 > do:store n', [5])).toEqual(['#1 > do:store n'])
    expect(again('#1 > do:text', [5])).toEqual(['#1 > do:text > dice'])
    expect(again('#1 > do:/a', [1, 3])).toEqual([
      '#1 > do:/a > rollCount',
      '#1 > do:/a#1',
    ])
  })

  test('of one of several runs still keeps them unique', () => {
    const {first, edit} = start(
      {
        a: 'rows: [A, B, C]',
        t: 'do: [{roll: ./a, rollCount: 2, unique: true}]',
      },
      [1, 2],
    )
    const edited = edit(first.saved, {do: 'reroll', at: '#1 > do:/a#1'}, [2, 3])
    expect(shown(edited)).toBe(lines('/t', '  /a: C', '  /a: B'))
  })

  test('changes a roll that an earlier one now rules out', () => {
    const {first, edit} = start(
      {
        a: 'rows: [A, B, C]',
        t: 'do: [{roll: ./a, export: {one: $roll}}, {roll: ./a, ignore: one}]',
      },
      [1, 2],
    )
    const edited = edit(first.saved, {do: 'reroll', at: '#1 > do:/a#1'}, [2, 3])
    expect(shown(edited)).toBe(lines('/t', '  /a: B', '  /a: C'))
    expect(edited.fresh).toEqual(['#1 > do:/a#1', '#1 > do:/a 2#1'])
  })

  test('of what rolled nothing itself rolls the value that decided it', () => {
    const {first, edit} = start(
      {
        colour: 'title: Colour\nrows: [Red, Blue]',
        shade: `
slots: {Red: ./red, Blue: ./blue}
rows: ["[Red]", "[Blue]"]`,
        red: 'rows: [Rust, Rose]',
        blue: 'rows: [Sky, Sea]',
        t: `
do: [{store: {colour: 1d2, other: 1d2}}]
slots:
  Colour: {roll: ./colour, total: colour}
  Shade: {roll: ./shade, total: colour}
  Other: {roll: ./colour, total: other}
rows: ["[Colour] [Shade], [Other]"]`,
      },
      [1, 1, 1, 2],
    )
    expect(shown(first)).toBe('/t: Red Rose, Red')
    const colour = edit(
      first.saved,
      {do: 'reroll', at: '#1 > 1:text > [Colour]#1'},
      [2, 1],
    )
    expect(shown(colour)).toBe('/t: Blue Sky, Red')
    // This one has dice beneath it, so its row stays.
    const shade = edit(
      first.saved,
      {do: 'reroll', at: '#1 > 1:text > [Shade]#1'},
      [1],
    )
    expect(shown(shade)).toBe('/t: Red Rust, Red')
  })

  test('follows a value to the row that wrote it, unless that is pinned', () => {
    const {first, edit} = start(
      {...WORLD, life: 'title: Life\nrows: [Moss, Deer, Lizards]'},
      [1],
    )
    const again = edit(first.saved, {do: 'reroll', at: LIFE}, [2])
    expect(shown(again)).toContain('Climate: Hot')
    expect(shown(again)).toContain('Life: Lizards')
    const pinned = edit(first.saved, {do: 'pin', at: CLIMATE, pinned: true})
    const held = edit(pinned.saved, {do: 'reroll', at: LIFE})
    expect(shown(held)).toBe(shown(first))
    expect(held.removedPins).toEqual([])
  })
})

describe('pick', () => {
  const hot = {from: 2, to: 2}

  test('takes the row, whose own steps still run, and pins it', () => {
    const {first, edit} = start(WORLD, [1, 2])
    const edited = edit(first.saved, {do: 'pick', at: CLIMATE, row: hot}, [1])
    expect(shown(edited)).toContain('It is 3 of 3.')
    expect(edited.result.root.steps[0]).toMatchObject({
      runs: [{state: 'picked', pinned: true, total: 2, row: hot}],
    })
    const {root} = edit(edited.saved, {do: 'reroll', at: '#1'}, [2]).result
    expect(root.steps[0]).toMatchObject({runs: [{state: 'picked', total: 2}]})
  })

  test('rolls a total within the row, unless it is given', () => {
    const {first, edit} = start(
      {t: 'dice: d10\ndo: ["[[1d4]]"]\nrows: [1-4|A, 5-10|B]'},
      [1, 3],
    )
    const pick = {do: 'pick', at: '#1', row: {from: 5, to: 10}} as const
    expect(edit(first.saved, pick, [2]).result.root.total).toBe(6)
    expect(edit(first.saved, {...pick, total: 9}).result.root).toMatchObject({
      total: 9,
      steps: [{plain: '3'}, {plain: 'B'}],
    })
  })

  test('may take what is ignored, or a row that another run has', () => {
    const {first, edit} = start(
      {
        a: 'rows: [A, B, C]',
        t: 'do: [{roll: ./a, rollCount: 2, unique: true, ignore: 3}]',
      },
      [1, 2],
    )
    const at = '#1 > do:/a#1'
    const same = edit(first.saved, {do: 'pick', at, row: hot})
    expect(shown(same)).toBe(lines('/t', '  /a: B', '  /a: B'))
    const third = edit(same.saved, {do: 'pick', at, row: {from: 3, to: 3}})
    expect(shown(third)).toBe(lines('/t', '  /a: C', '  /a: B'))
  })

  test('keeps to its column when that changes', () => {
    const {first, edit} = start(
      {
        a: `
columns: {place: [Town, Wild]}
fallbacks: [{store: {place: 1d2}}]
dice: d6
rows: [1-3/1-5|Rat, 4-6/6|Bear]`,
        t: 'do: [{store: {place: 1d2}}, {roll: ./a}]',
      },
      [1, 2],
    )
    const {saved} = edit(first.saved, {
      do: 'pick',
      at: '#1 > do:/a#1',
      row: {from: 4, to: 6},
      total: 5,
    })
    const moved = edit(saved, {do: 'reroll', at: '#1 > do:store place'}, [2])
    expect(shown(moved)).toContain('Bear')
  })
})

describe('type', () => {
  const at = '#1 > 1:text'

  test('replaces the text but not what the row does', () => {
    const {first, edit} = start(
      {t: 'rows: [{row: Rain, do: [{store: {wet: 1}}]}, Sun]'},
      [1],
    )
    const typed = edit(first.saved, {do: 'type', at, text: 'Drizzle'})
    expect(shown(typed)).toBe('/t: Drizzle')
    expect(typed.result.root).toMatchObject({
      row: {from: 1, to: 1},
      exports: {wet: 1},
      steps: [{typed: 'Drizzle', plain: 'Rain', pinned: true}, {}],
    })
    const back = edit(typed.saved, {do: 'type', at, text: null})
    expect(back.result).toEqual(first.result)
    expect(back.removedPins).toEqual([at])
  })

  test('is kept when the same row comes up again, and is lost otherwise', () => {
    const {first, edit} = start({t: 'rows: [Rain, Sun]'}, [1])
    const {saved} = edit(first.saved, {do: 'type', at, text: ''})
    const kept = edit(saved, {do: 'reroll', at: '#1'}, [1])
    expect(kept.result.root.steps[0]).toMatchObject({typed: ''})
    expect(kept.removedPins).toEqual([])
    const lost = edit(saved, {do: 'reroll', at: '#1'}, [2])
    expect(shown(lost)).toBe('/t: Sun')
    expect(lost.removedPins).toEqual([at])
    expect(lost.saved.recording).toEqual({'#1': {dice: [2]}})
  })

  test('fills a slot', () => {
    const {first, edit} = start(
      {a: 'rows: [red, blue]', t: 'slots: {A: ./a}\nrows: ["A [A] hat"]'},
      [1, 1],
    )
    const slot = '#1 > 1:text > [A]#1 > 1:text'
    expect(
      shown(edit(first.saved, {do: 'type', at: slot, text: 'green'})),
    ).toBe('/t: A green hat')
  })
})

describe('pin', () => {
  test('holds the rows beneath, while texts still show new values', () => {
    const {first, edit} = start(
      {
        ...WORLD,
        life: `inputs: [heat]${WORLD.life.replace('Moss', '"Moss at [[heat]]"')}`,
        t: WORLD.t.replace('total: temp', 'total: temp, with: {heat: temp}'),
      },
      [1, 2],
    )
    const {saved} = edit(first.saved, {do: 'pin', at: LIFE, pinned: true})
    const edited = edit(saved, {do: 'reroll', at: CLIMATE}, [2])
    expect(shown(edited)).toBe(
      lines(
        'World',
        '  Climate: Hot',
        '  It is 3 of 3.',
        '  Life: Moss at 3',
        '    Size: Large',
      ),
    )
    expect(edited.removedPins).toEqual([])

    // Unpinned, it goes by the temperature again.
    const loose = edit(edited.saved, {do: 'pin', at: LIFE, pinned: false}, [1])
    expect(shown(loose)).toContain('Life: Lizards')
  })

  test('survives a reroll of what it is part of', () => {
    const {first, edit} = start(
      {a: 'rows: [A, B, C]', t: 'do: [{roll: ./a}, {roll: ./a}]'},
      [1, 2],
    )
    const at = '#1 > do:/a 2#1'
    const {saved} = edit(first.saved, {do: 'pin', at, pinned: true})
    const edited = edit(saved, {do: 'reroll', at: '#1'}, [3])
    expect(shown(edited)).toBe(lines('/t', '  /a: C', '  /a: B'))
    // Rerolling the pinned run itself is asking for it to go.
    const direct = edit(saved, {do: 'reroll', at}, [3])
    expect(direct.removedPins).toEqual([at])
  })

  test('goes, and is reported, when a reroll leaves no place for it', () => {
    const {first, edit} = start(WORLD, [1, 2])
    const at = `${LIFE} > 1:/size#1`
    const {saved} = edit(first.saved, {do: 'pin', at, pinned: true})
    const edited = edit(saved, {do: 'reroll', at: CLIMATE}, [2, 1])
    expect(edited.removedPins).toEqual([at])
    expect(edited.result.orphans).toEqual([])
  })

  test('holds what is rerolled within it', () => {
    const {first, edit} = start(WORLD, [1, 2])
    const pinned = edit(first.saved, {do: 'pin', at: LIFE, pinned: true})
    const at = `${LIFE} > 1:/size#1`
    const inner = edit(pinned.saved, {do: 'reroll', at}, [1])
    expect(shown(inner)).toContain('Size: Small')
    const outer = edit(inner.saved, {do: 'reroll', at: '#1'}, [2])
    expect(shown(outer)).toContain('Size: Small')
  })
})

describe('open', () => {
  test('rolls what was waiting, until what it is part of is rerolled', () => {
    const {first, edit} = start(
      {a: 'rows: [A, B]', t: 'do: [{roll: ./a, deferred: true}, "[[1d6]]"]'},
      [4],
    )
    const at = '#1 > do:/a'
    expect(shown(first)).toBe(lines('/t', '  /a (not opened)', '  4'))
    const opened = edit(first.saved, {do: 'open', at}, [2])
    expect(shown(opened)).toBe(lines('/t', '  /a: B', '  4'))
    expect(shown(edit(opened.saved, {do: 'reroll', at}, [1]))).toContain('A')
    expect(shown(edit(opened.saved, {do: 'reroll', at: '#1'}, [4]))).toBe(
      shown(first),
    )
  })
})

describe('adding and removing runs', () => {
  const at = '#1 > do:/a'
  const tables = {
    a: 'rows: [A, B, C, D]',
    t: 'do: [{roll: ./a, rollCount: 2, unique: true}]',
  }
  const numbers = ({result}: Outcome) => {
    const [step] = result.root.steps
    return step.kind === 'generate' && step.runs.map(({number}) => number)
  }

  test('leaves the others as they are, and never uses a number twice', () => {
    const {first, edit} = start(tables, [1, 2])
    const three = edit(first.saved, {do: 'addRun', at}, [2, 3])
    expect(shown(three)).toBe(lines('/t', '  /a: A', '  /a: B', '  /a: C'))
    const without = edit(three.saved, {do: 'removeRun', at: `${at}#1`})
    expect(shown(without)).toBe(lines('/t', '  /a: B', '  /a: C'))
    expect(numbers(without)).toEqual([2, 3])
    const less = edit(without.saved, {do: 'removeRun', at: `${at}#3`})
    const more = edit(less.saved, {do: 'addRun', at}, [1])
    expect(numbers(more)).toEqual([2, 4])
  })

  test('a removed run takes its pins with it', () => {
    const {first, edit} = start(tables, [1, 2])
    const run = `${at}#2`
    const {saved} = edit(first.saved, {do: 'pin', at: run, pinned: true})
    expect(edit(saved, {do: 'removeRun', at: run}).removedPins).toEqual([run])
  })
})

describe('stopping at a choice', () => {
  const choices = {stopAtChoices: true}
  const tables = {
    size: 'choose: How big?\nrows: [Small, Large]',
    t: 'do: ["[[1d6]]", {roll: ./size}, {roll: ./size}, After]',
  }
  const at = '#1 > do:/size#1'

  test('asks one question at a time, and carries on from the answer', () => {
    const {first, edit} = start(tables, [5], choices)
    expect(first.question).toEqual({
      at,
      prompt: 'How big?',
      rows: [
        {range: {from: 1, to: 1}, text: 'Small'},
        {range: {from: 2, to: 2}, text: 'Large'},
      ],
    })
    expect(shown(first)).toBe(lines('/t', '  5', '  /size'))

    const row = {from: 2, to: 2}
    const second = edit(first.saved, {do: 'pick', at, row})
    expect(second.question?.at).toBe('#1 > do:/size 2#1')
    const done = edit(
      second.saved,
      {do: 'reroll', at: '#1 > do:/size 2#1'},
      [1],
    )
    expect(done.question).toBeUndefined()
    expect(shown(done)).toBe(
      lines('/t', '  5', '  /size: Large', '  /size: Small', '  After'),
    )
  })

  test('only happens when it is asked for', () => {
    expect(start(tables, [5, 1, 2]).first.question).toBeUndefined()
  })

  test('is left out when a total picks the row', () => {
    const t = 'do: [{roll: ./size, total: 1}]'
    expect(start({...tables, t}, [], choices).first.question).toBeUndefined()
  })

  test('offers only the rows that are left', () => {
    const t = 'do: [{roll: ./size, rollCount: 2, unique: true}]'
    const {first, edit} = start({...tables, t}, [], choices)
    const row = {from: 1, to: 1}
    const {question} = edit(first.saved, {do: 'pick', at, row})
    expect(question?.rows.map(({text}) => text)).toEqual(['Large'])
  })

  test('within a slot leaves the rest of the text for later', () => {
    const t = 'slots: {Size: ./size}\nrows: ["[Size] and [[1d6]]"]'
    const {first, edit} = start({...tables, t}, [1], choices)
    const slot = '#1 > 1:text > [Size]#1'
    expect(first.question?.at).toBe(slot)
    const done = edit(first.saved, {do: 'reroll', at: slot}, [2, 6])
    expect(shown(done)).toBe('/t: Large and 6')
  })

  test('keeps what comes later when an edit asks something new', () => {
    const {first, edit} = start(
      {
        ...tables,
        kind: 'rows: [Plain, {row: Fancy, do: [{roll: ./size}]}]',
        t: 'do: [{roll: ./kind}, "[[1d6]]"]',
      },
      [1, 5],
      choices,
    )
    const kind = '#1 > do:/kind#1'
    const asked = edit(first.saved, {do: 'reroll', at: kind}, [2])
    expect(asked.question?.at).toBe(`${kind} > 2:/size#1`)
    expect(asked.result.orphans).toEqual([])
    const row = {from: 1, to: 1}
    const done = edit(asked.saved, {do: 'pick', at: asked.question!.at, row})
    expect(shown(done)).toBe(
      lines('/t', '  /kind: Fancy', '    /size: Small', '  5'),
    )
  })
})

describe('choices in awkward places', () => {
  const choices = {stopAtChoices: true}
  const c = 'choose: Which?\nrows: [A, B]'

  test('nothing left to offer is an error, not a question', () => {
    const t = 'do: [{roll: ./c, rollCount: 3, unique: true}, "[[1d6]]"]'
    const {first, edit} = start({c, t}, [1, 2, 4])
    expect(shown(first)).toContain('nothing left to roll')
    const at = '#1 > do:text'
    expect(shown(edit(first.saved, {do: 'reroll', at}, [5]))).toContain('5')

    const stopping = start({c, t}, [], choices)
    const row = {from: 1, to: 1}
    const run = '#1 > do:/c'
    const one = stopping.edit(stopping.first.saved, {
      do: 'pick',
      at: `${run}#1`,
      row,
    })
    const all = stopping.edit(
      one.saved,
      {do: 'pick', at: `${run}#2`, row: {from: 2, to: 2}},
      [6],
    )
    expect(all.question).toBeUndefined()
  })

  test('answering keeps what changed tables have no place for', () => {
    const old = library({a: 'rows: [A, B]', t: 'do: [{roll: ./a}]'})
    const {saved} = old.run('t', {}, {dice: falling(2)})
    const changed = library({c, t: 'do: [{roll: ./c}]'})
    const asked = changed.replay(saved, choices) as Outcome
    const done = changed.edit(
      asked.saved,
      {do: 'reroll', at: asked.question!.at},
      {...choices, dice: falling(1)},
    )
    const orphan = {address: '#1 > do:/a#1', recorded: {dice: [2]}}
    expect(done.result.orphans).toEqual([orphan])
    expect(done.saved.recording[orphan.address]).toEqual({dice: [2]})
  })

  test('answering drops what the answer leaves no place for', () => {
    const tables = {
      ...WORLD,
      climate: `choose: Which?${WORLD.climate}`,
      kind: `
rows:
  - {row: Plain, do: [{store: {temp: 1}}]}
  - {row: Chosen, do: [{roll: ./climate, export: [temp]}]}`,
      t: 'do: [{roll: ./kind, export: [temp]}, {roll: ./life, total: temp}]',
    }
    const {first, edit} = start(tables, [1, 2], choices)
    const asked = edit(first.saved, {do: 'reroll', at: '#1 > do:/kind#1'}, [2])
    const size = `${LIFE} > 1:/size#1`
    expect(asked.saved.recording[size]).toEqual({dice: [2], loose: true})
    const {at} = asked.question!
    const hot = edit(asked.saved, {do: 'reroll', at}, [2, 1])
    expect(hot.result.orphans).toEqual([])
    expect(hot.saved.recording[size]).toBeUndefined()
    // The same temperature as before has a place for it after all.
    const cold = edit(asked.saved, {do: 'reroll', at}, [1])
    expect(cold.saved.recording[size]).toEqual({dice: [2]})
  })
})

test("a host's label for its version of the tables is kept", () => {
  const loaded = library({t: 'rows: [A, B]'})
  const saved = {...loaded.run('t').saved, contentVersion: 'abc123'}
  expect(loaded.replay(saved)).toMatchObject({saved})
  expect(
    loaded.edit(saved, {do: 'reroll', at: '#1'}).saved.contentVersion,
  ).toBe('abc123')
})

describe('an edit that makes no sense', () => {
  const {first, loaded} = start(
    {a: 'rows: [A, B]', t: 'do: [{roll: ./a}, Text, {store: {n: 1}}]'},
    [1],
  )
  const run = '#1 > do:/a#1'
  test.each<[Edit, string]>([
    [{do: 'reroll', at: '#2'}, 'There is nothing at #2.'],
    [
      {do: 'pick', at: run, row: {from: 1, to: 2}},
      `The run at ${run} has no row 1-2.`,
    ],
    [
      {do: 'pick', at: run, row: {from: 1, to: 1}, total: 2},
      '2 is not in the row 1.',
    ],
    [
      {do: 'pick', at: '#1', row: {from: 1, to: 1}},
      "There is no table's run at #1 to pick a row for.",
    ],
    [
      {do: 'type', at: run, text: 'x'},
      `There is no text at ${run} to replace.`,
    ],
    [
      {do: 'pin', at: '#1 > do:store n', pinned: true},
      'Only a run or a text can be pinned, not #1 > do:store n.',
    ],
    [
      {do: 'open', at: '#1 > do:/a'},
      'There is nothing at #1 > do:/a waiting to be opened.',
    ],
    [{do: 'addRun', at: '#1 > do:/a'}, "Runs can't be added at #1 > do:/a."],
    [
      {do: 'removeRun', at: run},
      `There is no run at ${run} that can be removed.`,
    ],
  ])('%j throws', (edit, message) => {
    expect(() => loaded.edit(first.saved, edit)).toThrow(message)
  })
})
