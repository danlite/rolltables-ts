# Rolltables

A library and CLI for defining random tables (D&D-style) in YAML and rolling on them, including tables that trigger further rolls and pass values between them.

## Language

**Table**:
A named list of rows selected among by rolling dice; the fundamental rollable unit.

**Bundle**:
An ordered list of references to tables that are rolled in sequence as one unit, sharing a context.

**Rollable**:
Either a table or a bundle — anything that can be looked up by identifier and rolled.

**Row**:
One entry in a table, owning a range of roll totals and a text result; may trigger further rolls.

**Reference**:
A pointer from a row (or bundle) to another rollable by path, with options for how to roll it (count, uniqueness, forced total, values to store).
_Avoid_: meta, ref (in prose)

**Inline table**:
A table written in place of a reference, directly under the row that triggers it; rolled once when that row is hit. It has no path of its own.
_Avoid_: nested table, sub-table, anonymous table

**Placeholder**:
A `[[...]]` token in row text that is evaluated when the row is hit — a dice expression, or a named value written into context.

**Context**:
The bag of named numeric values available while rolling; populated by placeholders and bundle stores, read by references (`total`, `rollCount`, `modifier`, `ignore`).

**Extra results**:
A table's (or bundle's) fixed dice line — free text with placeholders, evaluated once per roll regardless of which row is hit, and shown alongside the result (e.g. coin tallies, troop counts, durations).
_Avoid_: basic result, generic result, message
