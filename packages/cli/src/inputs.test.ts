import {describe, expect, test} from 'vitest'
import {parseArgs} from './args.ts'
import {readInputs} from './inputs.ts'

describe('inputs on the command line', () => {
  const known = [
    {name: 'climate', scale: ['Cold', 'Very hot']},
    {name: 'wealth'},
  ]

  test('are names from a scale, or numbers', () => {
    const {table, root, inputs} = parseArgs([
      'roll',
      'wild/weather',
      '--climate=very hot',
      '--wealth=-2',
      '--root=/tables',
    ])
    expect({table, root}).toEqual({table: 'wild/weather', root: '/tables'})
    expect(readInputs(inputs, known)).toEqual({climate: 2, wealth: -2})
    expect(readInputs({climate: '1'}, known)).toEqual({climate: 1})
  })

  test.each([
    [{climate: 'Mild'}, 'one of Cold, Very hot'],
    [{wealth: 'lots'}, 'a whole number'],
    [{region: '1'}, 'This takes climate, wealth'],
  ])('%j is refused', (written, message) => {
    expect(() => readInputs(written, known)).toThrow(message)
  })

  test.each([
    [['roll', 'a', '--climate'], 'needs a value'],
    [['roll', 'a', 'b'], 'Expected one table'],
    [['roll', '--climate=1'], 'Only roll with a table'],
  ])('%j is refused', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message)
  })
})
