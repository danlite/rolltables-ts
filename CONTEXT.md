# Rolltables

A library and CLI for defining random tables (D&D-style) in YAML and rolling on them, including tables that trigger further rolls and pass values between them. This glossary describes the v3 model; v2 terms it replaces are listed under _Avoid_.

## Language

### Rollables

**Rollable**:
Either a table or a bundle — anything that can be looked up by identifier and rolled.

**Table**:
A named list of rows selected among by rolling dice, plus an optional body run on every roll.

**Row**:
One entry in a table, owning a range of roll totals and a body.

**Bundle**:
A named body — commands run in sequence as one unit.

**Inline rollable**:
A table or bundle written in place inside a generate command; identified by its position, not a path.
_Avoid_: inline table, nested table, sub-table, anonymous table

### Bodies and commands

**Body**:
An ordered list of commands run as one unit; owned by a row, a bundle, or a table.
_Avoid_: script, sequence, procedure, steps

**Command**:
One step in a body: text, generate, or store.
_Avoid_: action, instruction

**Text** (command):
A command that emits prose, with placeholders evaluated when it runs.
_Avoid_: message, arbitrary, extra results, basic result, generic result

**Generate** (command):
A command that rolls a target rollable — by path or inline — with options for how to roll it and which of its values to export upward.
_Avoid_: reference, ref, meta, roll (as a noun)

**Store** (command):
A command that writes a named value into context, silently.
_Avoid_: set, save

**Export**:
The values a generate command names to bring up from the target into its own context.
_Avoid_: return, output

### Values

**Placeholder**:
A `[[...]]` token in text that is evaluated when the text runs — a dice expression or a named value read from context.

**Context**:
The bag of named numeric values available while a body runs; written by store commands and exports, read by placeholders and generate options.
