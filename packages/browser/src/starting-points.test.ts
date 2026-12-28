import {expect, test} from 'vitest'
import {corrected, isStartingPoint} from './starting-points.ts'

const table = (reaches: number, rolledBy = 0) => ({
  path: '/world',
  reaches,
  rolledBy,
})

test('a table that reaches many and that nothing rolls is a starting point', () => {
  expect(isStartingPoint(table(10), {})).toBe(true)
  expect(isStartingPoint(table(9), {})).toBe(false)
  expect(isStartingPoint(table(60, 1), {})).toBe(false)
})

test('a correction is followed whatever the table reaches', () => {
  expect(isStartingPoint(table(60, 1), {'/world': true})).toBe(true)
  expect(isStartingPoint(table(60), {'/world': false})).toBe(false)
  expect(isStartingPoint(table(60), {'/other': false})).toBe(true)
})

test('only what differs from the rule is kept', () => {
  const others = {'/other': true}
  expect(corrected(others, table(60, 1), true)).toEqual({
    '/other': true,
    '/world': true,
  })
  expect(corrected(others, table(60), false)).toEqual({
    '/other': true,
    '/world': false,
  })
  expect(corrected({...others, '/world': false}, table(60), true)).toEqual(
    others,
  )
})
