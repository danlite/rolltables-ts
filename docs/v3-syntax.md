# v3 YAML syntax

How v3 tables are written, settled in [v3 YAML syntax](https://linear.app/rpgbits/issue/DEV-89). `packages/core` reads it, and every example here is one of its tests. Vocabulary is in `CONTEXT.md`. The examples are made up, not taken from any book.

## Tables and rows

```yaml
title: Weather
dice: d10
rows:
  - 1-4|Clear
  - row: 5-8|Rain
    do:
      - roll: ./rain-strength
  - 9-10|Storm
```

- A row that only shows text is a string: `range|text`, or just the text when rows are numbered in order.
- A row that does more is `row` (the same string) plus `do`, its commands in order.
- A row may have a range and no text (`row: 5-8`). A blank row is `""`, and so is `row` when a row without a range has all its text in `do`. Putting the text in `do` lets it show a value stored just before it (see Values).
- YAML cuts plain text off at ` #` without an error, and rejects `: `. Quote text that contains either.
- `instructions` is prose for a person: shown, never run.
- `choose: Pick the weather` is the choice hint, with its prompt.

## Commands

`do` holds a list of commands wherever it appears: on a row, on a table (run before the row's own), or at the top of a file with no `rows`, which makes that file a bundle.

| Command | Written as |
|---|---|
| Text | a plain string |
| Generate | `roll:` with a path, or a table or bundle written in place |
| Store | `store:`, `add:` or `subtract:` with name and value pairs |

```yaml
title: Inn
do:
  - store: {guests: 2d6}
  - "Guests tonight: [[guests]]"
  - roll: ./rumour
    rollCount: 2
    unique: true
  - roll:
      title: Innkeeper's mood
      rows:
        - Cheerful
        - Tired
```

There is no shorthand such as `guests: +1`: YAML reads `+1` as plain 1, which would set the value instead of adding to it.

Options on `roll`: `rollCount`, `unique`, `ignore`, `modifier`, `total`, `dice`, `title`, `export`, `with`, `deferred`.

## Values

A stored value is read by its bare name, with no marker: `total: climate`, `rollCount: guests`. A name starts with a letter and cannot look like dice (`d6`).

`export` lists the names to bring up, or pairs to rename them, new name first:

```yaml
- roll: ./weather
  export: [temperature]
- roll: ./road
  export: {roadRoll: $roll}
```

## Text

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

A slot is a path or a `roll` with options. Inside the brackets, `:1` and `:2` pick one of several results, counting from 1, and `:lower` and `:upper` change case.

A slot takes only the text of the row it hits. Anything else that row rolls is listed beneath the text with the slot in it:

```yaml
title: Animal
slots: {Sound: ./sound}
rows:
  - {row: Dog, do: ["[Sound]"]}
```

```
Inn name: The Dog
  Bark
```

## Scales

A scale is a file of its own:

```yaml
title: Temperature
scale: [Freezing, Mild, Hot]
```

A file that uses one says which of its values it applies to:

```yaml
scales: {temperature: ./temperature}
do:
  - store: {temperature: Mild}
  - "It is [[temperature]]."
```

Positions count from 1, like rows without ranges. `scales` covers the whole file, including tables written in place inside it.

A table whose rows only pick a scale value uses `stores`, which stores the row hit under that name. Each row's text must match a name in the scale.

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

## Inputs and columns

`inputs` lists the values a rollable needs. `fallbacks` is a list of ordinary commands, each used only if something it fills is missing.

```yaml
title: Traveller
inputs: [temperature, wealth]
scales: {temperature: ./temperature}
fallbacks:
  - store: {temperature: 1d3}
  - roll: ./background
    export: [wealth]
```

`columns` names the input that picks the column, then lists the columns, or gives the path of a scale. Each row has one range per column, `—` where it has none.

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
  - —/21-100|Woodcutter
```

A caller passes a value with `with: {region: Forest}`. It needs nothing if its own context already has a `region`. `with` can only set inputs and columns that the target declares.

## Paths

`./` and `../` are relative to the file, `$/` is the folder named after the file, and `/` is the root of the tables. One of them is required.

## Problems reported when a table loads

Each comes with its file, and its line where there is one. Most make that table unavailable; the rest still load.

- Unknown keys, and values that can't be read as what they should be.
- Rows that are neither text nor a range, or that don't have a range for every column.
- Text cut off by ` #`.
- Options that contradict each other, or that can't apply to a bundle.
- A slot in the text that the table doesn't have. In a table with no slots, single brackets are ordinary text.
- Percent text adding up to more than 100%.
- Links that lead nowhere, or to a scale.
- `with` naming something its target doesn't declare.
- `stores` rows that don't match the scale, and names that are neither in it nor a value that anything sets.
- A fallback for something that isn't an input.

A table with one of these can still be rolled:

- Totals that no row covers, rows that overlap, and rows past what the dice can roll.
- On a d100, `1-5` in place of `01-05`.

Of two files with the same path (`a.yml` and `a.yaml`), the first is used and the other is reported.
