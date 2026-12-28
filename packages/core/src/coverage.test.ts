import {describe, expect, test} from 'vitest'
import {load} from './index.ts'

const problemsIn = (tables: Record<string, string>) =>
  load(
    Object.entries(tables).map(([path, text]) => ({path: `${path}.yml`, text})),
  ).problems.map(({path, line, message, minor}) => {
    expect(minor).toBe(true)
    return `${path.replace('.yml', '')}${line ? `:${line}` : ''} ${message}`
  })

describe('ranges and dice', () => {
  test.each([
    ['dice: d6\nrows: [1-3|A, 4-6|B]', []],
    ['dice: 2d6\nrows: [2-7|A, 8-12|B]', []],
    // Only the totals the dice can give have to be covered.
    ['dice: 2d2*10\nrows: [20|A, 30|B, 40|C]', []],
    ['dice: d100\nrows: [01-99|A, 00|B]', []],
    ['dice: d2\nrows: [A, B]', []],
    ['dice: d6\nrows: [1-2|A, 5|B]', ['t No row covers 3-4, 6.']],
    ['dice: d4\nrows: [A, B]', ['t No row covers 3-4.']],
    ['dice: d4\nrows:\n- 1-3|A\n- 3-4|B', ['t:4 3-4 overlaps 1-3.']],
    [
      'dice: d4\nrows:\n- 0-2|A\n- 3-5|B',
      [
        't:3 0-2 goes past what d4 can roll (1-4).',
        't:4 3-5 goes past what d4 can roll (1-4).',
      ],
    ],
    [
      'dice: d4\ncolumns: {region: [Coast, Forest]}\nrows: [1-4/1-2|A, —/4|B]',
      ['t No row covers 3 in the column Forest.'],
    ],
    [
      'dice: d100\nrows:\n- 1-5|A\n- 06-100|B',
      ['t:3 Write 1-5 with two digits, as in 01-05, like other d100 tables.'],
    ],
    [
      'rows: [1-2|A, 3|B]',
      [
        't The rows have ranges, but the table has no dice, and nothing rolls it with dice or a total.',
      ],
    ],
  ])('%j gives %j', (t, expected) => {
    expect(problemsIn({t})).toEqual(expected)
  })

  test('a table rolled with a modifier can go past its dice', () => {
    const t = 'dice: d4\nrows: [0-2|A, 3-9|B]'
    expect(problemsIn({t, by: 'do: [{roll: ./t, modifier: 2}]'})).toEqual([])
    expect(
      problemsIn({
        t: 'rows: [0|A, 2|B]',
        by: 'do: [{roll: ./t, total: 2}]',
      }),
    ).toEqual(['t No row covers 1.'])
    const short = 'dice: d6\nrows: [1-3|A, 4-5|B]'
    expect(
      problemsIn({t: short, by: 'do: [{roll: ./t, modifier: 1}]'}),
    ).toEqual(['t No row covers 6.'])
  })

  test('the table can still be rolled', () => {
    const library = load([{path: 't.yml', text: 'dice: d6\nrows: [1-3|A]'}])
    expect(library.problems).toHaveLength(1)
    expect(library.list()).toHaveLength(1)
  })
})
