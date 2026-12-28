# The table language (proposal)

A second way to write v3 tables, proposed in [Design an entirely new DSL for writing tables](https://linear.app/rpgbits/issue/DEV-146). It is made for random tables: rows, commands and values are the syntax, not strings and keys inside YAML.

It changes only the written form. A file in it compiles to the same model as the v3 YAML in [`v3-syntax.md`](v3-syntax.md), so the glossary in `CONTEXT.md` and ADR-0001 apply unchanged. v3 still ships on YAML, and no v3 engine reads either form yet.

A prototype reader, writer and converter are in `packages/rolltables/src/table-language`. Every pair of examples below is checked by its tests: the YAML and the table language must give the same model. The examples are made up, not taken from any book. Files end in `.roll`, a working name.

## At a glance

```yaml
title: On the road
dice: d100
columns:
  region: [Coast, Forest]
fallbacks:
  - store: {region: 1d2}
rows:
  - 01-60/01-20|Merchant
  - 61-100/—|Fisher
  - row: —/21-100|Woodcutter
    do:
      - store: {logs: 2d6}
      - "Carrying [[logs]] logs."
      - roll: ./rumour
        rollCount: 2
        unique: true
```

```roll
title On the road
dice d100
columns region = Coast, Forest
fallback store region = 1d2

01-60/01-20  Merchant
61-100/—     Fisher
—/21-100     Woodcutter
  store logs = 2d6
  > Carrying [[logs]] logs.
  roll ./rumour x2 unique
```

Three rules cover the whole language:

1. **The first word of a line says what the line is.** A range, or `-`, starts a row. `>` starts text. A keyword such as `title`, `roll` or `store` starts everything else. A line that starts with anything else is a problem, never a guess.
2. **Indentation says what belongs to what.** Lines under a row are that row's commands. Lines under a `roll` with no path are the table or bundle it rolls. Lines under text are more of that text.
3. **Text is never quoted.** It runs to the end of the line, and only `[[…]]` and `[Slot]` mean anything inside it.

## Tables and rows

```yaml
title: Weather
dice: d10
instructions: Roll each morning. Roll again if the party travels more than a day.
choose: Pick the weather
rows:
  - 1-4|Clear
  - row: 5-8|Rain
    do:
      - roll: ./rain-strength
  - 9-10|Storm
```

```roll
title Weather
dice d10
choose Pick the weather
instructions Roll each morning. Roll again if the party travels more than a day.

1-4   Clear
5-8   Rain
  roll ./rain-strength
9-10  Storm
```

- A row is its range, a space, then its text. Lining the text up is optional.
- A range is one number or two: `7`, `1-4`. A dash copied from a book (`1–4`) works, and `00` is read as 100.
- Rows numbered in order have no range and start with `- `.
- A row may have a range and no text; its text can then come from the commands under it.
- Whatever follows the range is text, so `true`, `010`, `Guards: 2`, `Fan #1` and `[Animal] tracks` need no quotes.
- `title`, `dice`, `choose` and `instructions` go above the rows, each on its own line.

A table inside a row inside a table costs one `roll` line and one step of indentation each time:

```yaml
title: Weather
dice: d10
rows:
  - 1-4|Clear
  - row: 5-8|Rain
    do:
      - roll:
          title: How hard
          dice: d6
          rows:
            - 1-4|Drizzle
            - row: 5-6|Downpour
              do:
                - roll: ./flood
  - 9-10|Storm
```

```roll
title Weather
dice d10

1-4   Clear
5-8   Rain
  roll
    title How hard
    dice d6
    1-4  Drizzle
    5-6  Downpour
      roll ./flood
9-10  Storm
```

## Commands

Commands go under a row, or above the rows to run on every roll. A file with commands and no rows is a bundle.

| Command | Written as |
|---|---|
| Text | `>` then the text |
| Generate | `roll` with a path, or with a table or bundle on the lines under it |
| Store | `store` with `=`, `+=` or `-=` |

```yaml
title: Inn
do:
  - store: {guests: 2d6}
  - "Guests tonight: [[guests]]"
  - add: {guests: 1}
  - roll: ./rumour
    rollCount: guests
    unique: true
  - roll:
      title: Innkeeper's mood
      rows:
        - Cheerful
        - Tired
```

```roll
title Inn

store guests = 2d6
> Guests tonight: [[guests]]
store guests += 1
roll ./rumour x guests unique
roll
  title Innkeeper's mood
  - Cheerful
  - Tired
```

`store guests += 1` adds and `store guests -= 1` subtracts. One line can store several values, separated by commas, if they all use the same sign.

A roll's options follow its path on the same line:

| Option | v3 YAML | Table language |
|---|---|---|
| Roll count | `rollCount: 2`, `rollCount: guests` | `x2`, `x guests` |
| Unique | `unique: true` | `unique` |
| Ignore | `ignore: [1-3, 7]` | `ignore 1-3, 7` |
| Modifier | `modifier: -2` | `modifier -2` |
| Total | `total: climate` | `total climate` |
| Dice | `dice: d8` | `dice d8` |
| Deferred | `deferred: true` | `deferred` |
| Export | `export: [temperature]` | `export temperature` |
| Export, renamed | `export: {roadRoll: $roll}` | `export roadRoll = $roll` |
| With | `with: {region: Forest}` | `with region = Forest` |
| Title | `title: Tonight's rumour` | `title Tonight's rumour`, last on the line |

A `roll` with no path rolls what is written under it, and its options stay on the `roll` line: `roll x2 unique`.

## Values

A value is a number, dice, or a name, read by its bare name as in v3. A name starts with a letter and cannot look like dice.

```yaml
do:
  - roll: ./weather
    export: [temperature]
  - roll: ./road
    export: {roadRoll: $roll}
  - roll: ./milestone
    total: roadRoll
```

```roll
roll ./weather export temperature
roll ./road export roadRoll = $roll
roll ./milestone total roadRoll
```

## Text

Text is written exactly as in v3 YAML, so it can be pasted from one form to the other.

| Written | Does |
|---|---|
| `[[2d6]]` | rolls and shows the total |
| `[[guests]]` | shows a stored value, by name if it has a scale |
| `[[human (74%)]], [[elf (26%)]]` | percent text: marks the one that came up |
| `[Style]` | fills a slot |

```yaml
title: Inn name
slots:
  Animal: ./animal
  Thing: {roll: ./thing, rollCount: 2, unique: true}
rows:
  - The [Animal]
  - "[Thing:1] and [Thing:2:lower]"
```

```roll
title Inn name
slot Animal = ./animal
slot Thing = ./thing x2 unique

- The [Animal]
- [Thing:1] and [Thing:2:lower]
```

A slot is one `slot` line: its name, `=`, then what a `roll` line would hold.

Long text runs on over the lines indented under a `>` or under `instructions`. The lines are joined with a space, and a blank line between them is a line break. A row's own text stays on the row's line; to wrap it, leave the row as just its range and put the text under it.

```yaml
title: Omens
dice: d6
instructions: >-
  Roll when the party makes camp.

  A result already rolled this week counts as no omen.
rows:
  - 1-5|None
  - row: 6|
    do:
      - A raven lands on the tallest tent and will not leave until someone gives it a name.
```

```roll
title Omens
dice d6
instructions Roll when the party makes camp.

  A result already rolled this week counts as no omen.

1-5  None
6
  > A raven lands on the tallest tent and will not leave until someone gives it
    a name.
```

## Scales

A scale is a file of its own:

```yaml
title: Temperature
scale: [Freezing, Mild, Hot]
```

```roll
title Temperature
scale Freezing, Mild, Hot
```

A file that uses one says which of its values it applies to:

```yaml
scales: {temperature: ./temperature}
do:
  - store: {temperature: Mild}
  - "It is [[temperature]]."
```

```roll
scales temperature = ./temperature

store temperature = Mild
> It is [[temperature]].
```

`stores` stores the row hit under that name:

```yaml
title: Tonight's temperature
dice: d6
scales: {temperature: ./temperature}
stores: temperature
rows:
  - 1-2|Freezing
  - 3-5|Mild
  - 6|Hot
```

```roll
title Tonight's temperature
dice d6
scales temperature = ./temperature
stores temperature

1-2  Freezing
3-5  Mild
6    Hot
```

## Inputs and columns

`inputs` lists the values a rollable needs. Each `fallback` line is an ordinary `roll` or `store`, used only if something it fills is missing.

```yaml
title: Traveller
inputs: [temperature, wealth]
scales: {temperature: ./temperature}
fallbacks:
  - store: {temperature: 1d3}
  - roll: ./background
    export: [wealth]
do:
  - "A traveller dressed for [[temperature]] weather."
```

```roll
title Traveller
inputs temperature, wealth
scales temperature = ./temperature
fallback store temperature = 1d3
fallback roll ./background export wealth

> A traveller dressed for [[temperature]] weather.
```

`columns` names the input that picks the column, then lists the columns or gives the path of a scale. A row has one range per column, joined by `/`, with `—` or `-` where it has none. The first example on this page shows it; a caller picks a column with `with`:

```yaml
do:
  - roll: ./on-the-road
    with: {region: Forest}
```

```roll
roll ./on-the-road with region = Forest
```

## Paths

As in v3: `./` and `../` are relative to the file, `$/` is the folder named after the file, and `/` is the root of the tables. One of them is required.

A table's path does not include `.yml` or `.roll`, so rewriting a file in the other form leaves its path, and anything recorded under that path, as it was.

## Comments

A line that starts with `#` is a comment. A `#` anywhere else is text: `7  Fan #1` keeps all of it. So is a `#` line indented under text, because nothing written as text may disappear.

## Problems reported when a file is read

Each problem gives its line and column, and one problem does not stop the rest of the file being read.

```
weather.roll:3:1  Write "title" without the colon: a keyword is followed by a space.
weather.roll:4:1  A row is its range, a space, then its text, with no "|": 1-4 Clear.
weather.roll:6:3  Can't tell what this line is; did you mean "roll"? A line starts with a range (1-4), "- " for a row without one, ">" for text, or a keyword such as title, dice, roll or store.
weather.roll:9:1  "111–" has only one end. Write the number on its own: a total past either end of a table already picks its first or last row.
```

Reported today: lines that can't be told apart, ranges that can't be read, rows with and without ranges in one table, the wrong number of ranges for the columns, a command written after the rows, a command indented into the text above it, options that can't be combined (`total` with `unique`, `export` with a roll count or `deferred`), placeholders that are neither dice, a name nor percent text, and tabs used to indent.

Left to the engine, as for YAML: links that lead nowhere, `with` naming something its target doesn't declare, slots that aren't declared, and `stores` rows that don't match the scale.

## What became of each pain point

| Pain point in v3 YAML | In the table language |
|---|---|
| Deep nesting | A table inside a row is one `roll` line and one indent. There is no `rows`, `row` or `do`. |
| Text cut off at ` #` | `#` is only a comment at the start of a line of its own. |
| Quoting `: ` and `[`, and words read as something else | Row text and `>` text are never quoted and never read as anything but text. |
| `+1` read as 1 | `store guests += 1`. A sign is part of the command, not the value. |
| A small language hidden in strings | Ranges, values, paths, placeholders and slots are read by the same reader as everything else, and reported with a line and column. |

## Converting from v3 YAML

The converter follows the plan made for [Migration: v2 → v3 converter](https://linear.app/rpgbits/issue/DEV-90):

- **Convert, don't improve.** A file is written only if reading it back gives exactly the model its YAML gave. Any difference is a converter bug.
- **It can be run again and again.** It writes `.roll` files to a folder of its own and leaves the YAML alone.
- **What it can't carry over goes in a report**, with no markers left in files and no guesses.
- **Comments are kept**, each above the nearest row or command it was written in.
- **Shared YAML sections are written out in full** at each use, and the file is named in the report. The language has no way to share a section; see below.
- **Paths don't change**, so entries recorded under a table's path still replay.

It reads v3 YAML, not v2, so it comes after the v2 → v3 switch. Run on the private tables as they are today, it wrote the 1,115 of 1,869 files that are already valid v3 YAML, each reading back as the same model with its comments in place, and refused the rest with the v2 features it found.

```
npm run table-language -- convert <tables folder> <output folder>
npm run table-language -- check <file or folder>...
npm run table-language -- print <file.yml | file.roll>
```

## The four open questions

These are recommendations for Dan to settle, not decisions.

**1. Does it replace YAML, or sit beside it?** Beside it, to begin with. Both forms compile to one model, a path is the same in either, and a library could hold a mix. The v2 → v3 conversion leaves about 1,120 of 1,869 files untouched because a plain table reads the same in v3; moving everything to this language would rewrite all of them for little gain, while the tables that nest, store and export gain the most. The cost of keeping both is a second reader to maintain (about 800 lines here, sharing its checks with the YAML reader).

**2. How much editor support is needed for it to be worth it?** Problems with a line and column are the part that matters most, and the prototype has them. Highlighting is small work because the first word decides the line. Completing paths needs an editor extension that knows the library; the language is usable without it. Estimate, in agent-days (one person driving an agent for a day, review included): highlighting 0.5, problems shown in the editor 1, path completion 1, plus about 25% for fitting them together, so roughly 3.

**3. Can it stay readable to someone transcribing a table from a book?** A plain table is the book's table with `title` and `dice` above it. Run through the row grammar, all 24,742 plain rows in the private tables come back with their range and text unchanged, including ranges with a book's dashes.

**4. ADR-0001 ruled out an expression language. Does that still hold?** Yes. Nothing here is an expression: a value is still a number, dice or a name, and `+=` and `-=` are the store command's add and subtract. There are no conditions, loops or arithmetic. A grammar of its own makes adding them easy, which is a reason to keep the ruling written down, not to relax it.

## Left open

- **Storing and showing in one go.** A row that rolls a number, shows it and uses it later needs a `store` line and a `>` line. `[[logs = 2d6]]` in row text could stand for both. It is left out because v3 decided placeholders only read.
- **Sharing a section within a file.** YAML anchors do this in a few files today. The language could name a table written in place and roll it again by that name; moving it to a file of its own would change paths.
- **One-ended ranges** such as `111–` are a problem, in line with the v2 → v3 plan to write `111`. [Rows with open-ended ranges, such as "111–", are silently dropped](https://linear.app/rpgbits/issue/DEV-145) is still open.
- **A literal `[Word]` in text** has no spelling in v3 YAML either. Whatever v3 settles on applies to both forms.
- **A value of several words that contains an option's word**, such as a scale value called "very unique" after `with`, can't be written on a `roll` line. The converter reports it.
- **The name and `.roll`** are placeholders.
