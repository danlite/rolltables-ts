import * as fs from 'node:fs'
import * as path from 'node:path'
import {Bundle, Table, TextCommand} from '../model'
import {parse} from '../parse'
import {print} from '../print'
import {printText} from '../shared'
import {readYaml} from '../yaml'

const lines = (...text: string[]) => text.join('\n') + '\n'

const table = (source: string): Table => {
  const {file, problems} = parse(source)
  expect(problems).toEqual([])
  if (file?.kind !== 'table') throw new Error('not a table')
  return file
}

const bundle = (source: string): Bundle => {
  const {file, problems} = parse(source)
  expect(problems).toEqual([])
  if (file?.kind !== 'bundle') throw new Error('not a bundle')
  return file
}

const rowText = (file: Table): string[] =>
  file.rows.map((row) => printText((row.body[0] as TextCommand).parts))

const problemsIn = (source: string): string[] =>
  parse(source).problems.map(
    ({line, column, message}) => `${line}:${column} ${message}`,
  )

describe('the reference', () => {
  const reference = fs.readFileSync(
    path.join(__dirname, '../../../../../docs/table-language.md'),
    'utf8',
  )
  const blocks = [...reference.matchAll(/```(\w*)\n([\s\S]*?)```/g)].map(
    ([, language, source]) => ({language, source}),
  )
  const pairs = blocks.flatMap((block, index) =>
    block.language === 'roll' && blocks[index - 1]?.language === 'yaml'
      ? [{yaml: blocks[index - 1].source, roll: block.source}]
      : [],
  )

  test('pairs every table language example with its YAML', () => {
    expect(pairs.length).toBe(
      blocks.filter(({language}) => language === 'roll').length,
    )
    expect(pairs.length).toBeGreaterThan(10)
  })

  test.each(pairs)('example %# gives the same model in both forms', (pair) => {
    const fromYaml = readYaml(pair.yaml)
    const fromRoll = parse(pair.roll)
    expect(fromYaml.problems).toEqual([])
    expect(fromRoll.problems).toEqual([])
    expect(fromRoll.file).toEqual(fromYaml.file)
    expect(fromRoll.file).toBeDefined()
  })

  test.each(pairs)('example %# is written back out as it stands', (pair) => {
    const {file} = parse(pair.roll)
    const written = print(file!)
    expect(parse(written).file).toEqual(file)
    // The writer keeps text on one line; this example wraps some by hand.
    if (!pair.roll.startsWith('title Omens')) expect(written).toBe(pair.roll)
  })

  test('reports the problems it shows', () => {
    const shown = blocks
      .filter(({source}) => source.startsWith('weather.roll:'))[0]
      .source.trim()
      .split('\n')
      .map((line) => line.replace('weather.roll:', '').replace('  ', ' '))
    expect(
      problemsIn(
        lines(
          'dice d10',
          '',
          'title: Weather',
          '1-4|Clear',
          '5-8  Rain',
          '  rol ./rain-strength',
          '9-10  Storm',
          '',
          '111–  Hurricane',
        ),
      ),
    ).toEqual(shown)
  })
})

describe('rows', () => {
  test('text needs no quotes, whatever it holds', () => {
    const text = [
      'No',
      'Guards: 2 at the gate',
      'Fan #1 of the bard',
      '[Animal] tracks',
      '- a dash, a | bar and a > sign',
      '3 goblins',
      'roll ./nothing, this is only text',
    ]
    const file = table(lines('dice d8', ...text.map((t, i) => `${i + 1} ${t}`)))
    expect(rowText(file)).toEqual(text)
  })

  test('a row with no range starts with a dash', () => {
    const file = table(lines('- No', '- 3 goblins', '- 2d6 rats'))
    expect(file.rows.map((row) => row.ranges)).toEqual([
      undefined,
      undefined,
      undefined,
    ])
    expect(rowText(file)).toEqual(['No', '3 goblins', '2d6 rats'])
  })

  test("ranges read a book's dashes, and 00 as 100", () => {
    const file = table(lines('01–10 Low', '11—99 Middle', '00 High'))
    expect(file.rows.map((row) => row.ranges)).toEqual([
      [{from: 1, to: 10}],
      [{from: 11, to: 99}],
      [{from: 100, to: 100}],
    ])
  })

  test('a row has one range for each column, and may have none in some', () => {
    const file = table(
      lines(
        'columns region = Coast, Forest',
        '01-60/01-20 Merchant',
        '61-100/- Fisher',
        '—/21-100 Woodcutter',
      ),
    )
    expect(file.rows.map((row) => row.ranges)).toEqual([
      [
        {from: 1, to: 60},
        {from: 1, to: 20},
      ],
      [{from: 61, to: 100}, null],
      [null, {from: 21, to: 100}],
    ])
  })

  test('the text on a row is the first command of its body', () => {
    const sameLine = table(lines('1 Rain', '  roll ./flood'))
    const underneath = table(lines('1', '  > Rain', '  roll ./flood'))
    expect(sameLine).toEqual(underneath)
  })
})

describe('text', () => {
  test('runs on over the lines under it, with a blank line as a line break', () => {
    const file = bundle(
      lines(
        '> The first line',
        '  runs on here.',
        '',
        '  # is still text here, as is roll.',
        '> A second text.',
      ),
    )
    expect(
      file.body.map((command) => printText((command as TextCommand).parts)),
    ).toEqual([
      'The first line runs on here.\n# is still text here, as is roll.',
      'A second text.',
    ])
  })

  test('holds dice, values, percent text and slots', () => {
    const file = bundle(
      '> [[2d6]] guests, [[mood]], [[human (74%)]] or [[elf (26%)]], at the [Sign:2:upper] [see p. 12]\n',
    )
    expect((file.body[0] as TextCommand).parts).toEqual([
      {kind: 'dice', formula: '2d6'},
      {kind: 'literal', text: ' guests, '},
      {kind: 'value', name: 'mood'},
      {kind: 'literal', text: ', '},
      {kind: 'percent', text: 'human', chance: 74},
      {kind: 'literal', text: ' or '},
      {kind: 'percent', text: 'elf', chance: 26},
      {kind: 'literal', text: ', at the '},
      {kind: 'slot', name: 'Sign', index: 2, letterCase: 'upper'},
      {kind: 'literal', text: ' [see p. 12]'},
    ])
  })
})

describe('commands', () => {
  test('store sets, adds and subtracts', () => {
    const file = bundle(
      lines(
        'store guests = 2d6, tables = 4',
        'store guests += 1',
        'store guests -= tables',
        'store temperature = Very hot',
      ),
    )
    expect(file.body).toEqual([
      {
        type: 'store',
        op: 'set',
        values: [
          {name: 'guests', value: {kind: 'dice', formula: '2d6'}},
          {name: 'tables', value: {kind: 'number', value: 4}},
        ],
      },
      {
        type: 'store',
        op: 'add',
        values: [{name: 'guests', value: {kind: 'number', value: 1}}],
      },
      {
        type: 'store',
        op: 'subtract',
        values: [{name: 'guests', value: {kind: 'name', name: 'tables'}}],
      },
      {
        type: 'store',
        op: 'set',
        values: [
          {name: 'temperature', value: {kind: 'name', name: 'Very hot'}},
        ],
      },
    ])
  })

  test('a roll takes every option on its line', () => {
    const file = bundle(
      lines(
        'roll ./a x2 unique ignore 1-3, 7, worst modifier +2 dice d8',
        'roll ./b total Very hot deferred',
        'roll ./c export heat, roadRoll = $roll',
        'roll ./f ×1d4',
        "roll ./d with region = Dense forest, first = 0 title Tonight's rumour, unique",
        'roll ./e modifier total total total',
      ),
    )
    expect(file.body).toEqual([
      {
        type: 'generate',
        target: {path: './a'},
        rollCount: {kind: 'number', value: 2},
        unique: true,
        ignore: [
          {kind: 'range', from: 1, to: 3},
          {kind: 'number', value: 7},
          {kind: 'name', name: 'worst'},
        ],
        modifier: {kind: 'number', value: 2},
        dice: 'd8',
      },
      {
        type: 'generate',
        target: {path: './b'},
        total: {kind: 'name', name: 'Very hot'},
        deferred: true,
      },
      {
        type: 'generate',
        target: {path: './c'},
        export: [
          {name: 'heat', from: 'heat'},
          {name: 'roadRoll', from: '$roll'},
        ],
      },
      {
        type: 'generate',
        target: {path: './f'},
        rollCount: {kind: 'dice', formula: '1d4'},
      },
      {
        type: 'generate',
        target: {path: './d'},
        with: [
          {name: 'region', value: {kind: 'name', name: 'Dense forest'}},
          {name: 'first', value: {kind: 'number', value: 0}},
        ],
        title: "Tonight's rumour, unique",
      },
      // A value may share a name with an option: where it sits decides.
      {
        type: 'generate',
        target: {path: './e'},
        modifier: {kind: 'name', name: 'total'},
        total: {kind: 'name', name: 'total'},
      },
    ])
  })
})

describe('problems', () => {
  test.each([
    [
      'a row among rows without ranges',
      lines('- One', '2 Two'),
      "2:1 Some rows have a range and some don't.",
    ],
    [
      'too many ranges',
      lines('1/2 One'),
      '1:1 This row has ranges for several columns',
    ],
    [
      'too few ranges',
      lines('columns c = A, B', '1 One'),
      '2:1 This row has 1 ranges, but the table has 2 columns.',
    ],
    [
      'a command after the rows',
      lines('1 One', 'roll ./x'),
      "2:1 This comes after the table's rows.",
    ],
    [
      'a command indented into text',
      lines('1 One', '  > Text', '    roll ./x'),
      '3:5 This looks like a command, but it is indented under text',
    ],
    [
      'lines under a roll that names a path',
      lines('roll ./x', '  x2'),
      '2:3 Nothing goes under a roll that names a path',
    ],
    [
      'a roll with nothing to roll',
      lines('roll x2'),
      '1:6 "roll" needs a path',
    ],
    [
      'an unknown option',
      lines('roll ./x twice'),
      '1:10 Expected an option here, but found "twice".',
    ],
    [
      'total with unique',
      lines('roll ./x total 3 unique'),
      "1:1 total picks the row in place of dice, so it can't be combined with unique.",
    ],
    [
      'export from a repeated roll',
      lines('roll ./x x2 export a'),
      "1:1 A roll that sets a roll count can't export.",
    ],
    [
      'export from a deferred roll',
      lines('roll ./x deferred export a'),
      "1:1 A deferred roll can't export.",
    ],
    [
      'storing a reserved name',
      lines('store $roll = 1'),
      '1:7 Names starting with "$" are reserved',
    ],
    [
      'mixing signs in one store',
      lines('store a = 1, b += 2'),
      '1:16 One store line does one thing',
    ],
    [
      'a placeholder that is neither dice nor a name',
      lines('1 [[@n:2d6]] goblins'),
      '1:3 Can\'t read "[[@n:2d6]]".',
    ],
    [
      'a text fallback',
      lines('fallback > hello', '- One'),
      '1:10 A fallback fills in a missing value',
    ],
    [
      'dice on a bundle',
      lines('dice d6', 'roll ./x'),
      '1:1 dice only applies to a table, and this has no rows.',
    ],
    ['an empty file', '', '1:1 Nothing to roll'],
    ['tabs', lines('1 One', '\troll ./x'), '2:3 Indent with spaces, not tabs.'],
    [
      'uneven indentation',
      lines('roll', '    - One', '  - Two'),
      "3:3 This line's indentation doesn't line up",
    ],
    [
      'a YAML habit',
      lines('rows:', '  - 1-4|Clear'),
      '1:1 Rows need no heading',
    ],
  ])('%s', (_name, source, expected) => {
    expect(problemsIn(source).join('\n')).toContain(expected)
  })

  test('one problem does not stop the rest of the file being read', () => {
    const {file, problems} = parse(lines('titel Weather', '1 Clear', '2 Rain'))
    expect(problems).toHaveLength(1)
    expect(problems[0].message).toContain('did you mean "title"?')
    expect((file as Table).rows).toHaveLength(2)
  })
})

describe('converting from v3 YAML', () => {
  const yaml = lines(
    '# Made up for the tests',
    'title: Camp',
    'instructions: >-',
    '  Roll when the party makes camp, and again each time the watch changes or the fire is left to burn low.',
    '',
    '  Never roll twice in one hour.',
    'dice: d6',
    'rows:',
    '  - "1-3|No: nothing stirs"',
    '  # the loud one',
    '  - row: 4-6|Wolves',
    '    do:',
    '      - store: {wolves: 2d4}',
    '      # shown to the players',
    '      - "[[wolves]] wolves circle the camp."',
    '      - roll: &mood',
    '          title: Mood',
    '          rows: [Hungry, "No"]',
    '      - roll: *mood',
    '        rollCount: 2',
  )

  test('writes a file that reads back as the same model', () => {
    const read = readYaml(yaml)
    expect(read.problems).toEqual([])
    const written = print(read.file!, read.comments)
    expect(parse(written)).toEqual({file: read.file, problems: []})
    expect(written).toBe(
      lines(
        '# Made up for the tests',
        'title Camp',
        'dice d6',
        'instructions Roll when the party makes camp, and again each time the watch',
        '  changes or the fire is left to burn low.',
        '',
        '  Never roll twice in one hour.',
        '',
        '1-3  No: nothing stirs',
        '# the loud one',
        '4-6  Wolves',
        '  store wolves = 2d4',
        '  # shown to the players',
        '  > [[wolves]] wolves circle the camp.',
        '  roll',
        '    title Mood',
        '    - Hungry',
        '    - No',
        '  roll x2',
        '    title Mood',
        '    - Hungry',
        '    - No',
      ),
    )
  })

  test('keeps a row with nothing on it', () => {
    const read = readYaml(lines('rows:', '  - Smith', '  - ""'))
    expect(read.problems).toEqual([])
    const written = print(read.file!)
    expect(written).toBe(lines('- Smith', '-'))
    expect(parse(written)).toEqual({file: read.file, problems: []})
  })

  test('keeps a long row on one line, and a line break under it', () => {
    const long = 'A long row. '.repeat(12).trim()
    const read = readYaml(
      lines('rows:', `  - 1|${long}`, '  - "2|Two\\n\\nlines"'),
    )
    const written = print(read.file!)
    expect(written).toBe(
      lines(`1  ${long}`, '2', '  > Two', '', '', '    lines'),
    )
    expect(parse(written)).toEqual({file: read.file, problems: []})
  })

  test('notes a section shared within the file', () => {
    expect(readYaml(yaml).notes).toEqual([
      'Shares a section within the file (mood). The table language has no way to share one, so each use is written out in full.',
    ])
  })

  test('reports what YAML made of unquoted text', () => {
    const {problems} = readYaml(
      lines('rows:', '  - true', '  - 010', '  - ~', '  - Yes, really'),
    )
    expect(problems.map(({message, where}) => `${where}: ${message}`)).toEqual([
      'rows[0]: YAML read this as true, not as text. Put it in quotes.',
      'rows[1]: YAML read this as the number 10, not as text. Put it in quotes.',
      'rows[2]: YAML read this as null, not as text. Put it in quotes.',
    ])
  })

  test('reports keys it does not know', () => {
    const {problems} = readYaml(
      lines('title: T', 'rowz: []', 'do:', '  - roll: ./x', '    count: 2'),
    )
    expect(problems.map(({message, where}) => `${where}: ${message}`)).toEqual([
      'rowz: Unknown key "rowz".',
      'do[0].count: Unknown key "count".',
    ])
  })
})
