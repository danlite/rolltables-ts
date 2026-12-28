# Rolltables

A library and CLI for defining random tables (D&D-style) in YAML and rolling on them, including tables that trigger further rolls and pass values between them. This glossary describes the v3 model; v2 terms it replaces are listed under _Avoid_.

## Language

### Rollables

**Rollable**:
Either a table or a bundle — anything that can be looked up by identifier and rolled.

**Table**:
A named list of rows selected among by rolling dice, plus an optional body run on every roll. The dice are rolled first, then the table's body runs, then the row's; both bodies share one context, so a row can read what its table's body wrote.

**Row**:
One entry in a table, owning a range of roll totals and a body. A total past either end of the table picks the first or last row; a total that falls in a gap between rows is an error.

**Bundle**:
A named body — commands run in sequence as one unit.

**Columns**:
What makes one table hold several side by side, each with its own ranges over the same rows. Which column a run uses is an input; a number past either end uses the first or last column.
_Avoid_: dimension, multi-dimensional table

**Choice hint**:
A mark on a table saying a person should be offered the choice of row; where nobody chooses, it is rolled. A host decides for each roll whether to stop at these or roll straight through. Any row can be picked without the hint.
_Avoid_: selectable table

**Instructions**:
Prose on a rollable that tells a person how to use it; shown, never run.

**Inline rollable**:
A table or bundle written in place inside a generate command; it has no path, so it is identified by its place among the inline rollables of the same body.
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
A command that rolls a target rollable — by path or inline — with options for how to roll it and which of its values to export upward. A roll count of zero rolls nothing; a negative one is an error.
_Avoid_: reference, ref, meta, roll (as a noun; in table files the command is written `roll`)

**With** (generate option):
Values a generate sets in its target's copy of the context, for that run only; how a caller fills an input under another name, or picks a table's column. It can only name inputs and columns the target declares.
_Avoid_: dimension, arguments

**Deferred** (generate option):
Marks a generate that is left unrolled until a person asks for it. It cannot export, since nothing later in the body could rely on the values.
_Avoid_: autoEvaluate, lazy, collapsed

**Total** (generate option):
A fixed number that picks the target table's row in place of dice; a modifier still applies to it. It cannot be combined with the options that only make sense for dice: dice, ignore, unique and roll count.

**Ignore / unique** (generate options):
What a generate refuses to roll. _Ignore_ skips the totals it lists; _unique_ skips every total of a row the same generate has already hit. Leaving nothing to roll is an error.
_Avoid_: reroll (reserved for editing an entry)

**Store** (command):
A command that writes a named value into context, silently: it sets, adds to, or subtracts from the value under a key. What it writes may be a constant, a value read from context, or a dice roll (recorded like any dice). Adding to or subtracting from an absent key is an error.
_Avoid_: set, save

**Export**:
The values a generate command names to bring up from the target run into its own context. Only values the target run itself wrote are eligible — its stores, its own exports, and its roll — never values that came down in the copy or filled an input; a name the run never wrote is skipped, and the missing value is only an error where something later reads it. A generate that sets a roll count cannot export.
_Avoid_: return, output

### Values

**Placeholder**:
A `[[...]]` token in text that is evaluated when the text runs — a dice expression or a named value read from context.

**Percent text** (placeholder):
A run of alternatives written with their chances, all shown with the one that came up marked. It is decided by a d100, recorded like any dice. Chances under 100 in total leave room for none; over 100 is an error.

**Slot**:
A named gap in a table's text, filled with the text of another table's roll. It targets a table, never a bundle, and takes only the text of the row hit; whatever else that roll came to is listed beneath the text. It rolls when the text first mentions it and is reused for the rest of that table run. It may ask for a change of letter case or for the nth of several rolls. Slots carry text only and never enter the context.
_Avoid_: input (reserved for values a run needs), template variable

**Input**:
A named value a rollable declares it needs. It may name a fallback, a constant or something to roll, and one fallback roll may fill several inputs together. A person may supply it instead. An input with no value and no fallback is an error. An input is filled by a value of the same name in the context copied down, or by the generate's _with_; fallbacks for whatever is still missing roll first, in the order declared, before the run's own dice. Once filled it is part of the run's context, so it is copied down to everything the run generates, but it is not something the run wrote, so it is never exported.
_Avoid_: parameter, argument, slot

**Scale**:
An ordered list of names, such as climates, gravities or tech levels, whose values are held as positions in the list. The context holds only the number, which may run past either end of the list; text can show the name, using the nearest one.
_Avoid_: enum, named value

**Context**:
The bag of named values available while a body runs, always numbers. Reading a name that is not there is an error. It is filled by inputs and _with_, written by store commands and exports, and read by placeholders, by store commands, and by the generate options that take a number: roll count, total, modifier and ignore. A generate hands its target a copy of the caller's context, snapshotted when the command runs; the target's writes stay local and reach the caller only through export.

**`$roll`**:
The total that picked a table's row, after any modifier and even when it is past the table's ends. It belongs to that one table run: the table's own bodies can read it and a generate can export it under a name, but it is not part of the context, so it is never copied down to a target. A bundle has none. Names starting with `$` are reserved; store cannot write them.
_Avoid_: previous roll, `$previousRoll`

### Results and kept output

**Result tree**:
What rolling a rollable produces: a tree of alternating runs and steps, each holding its outcome (row hit, dice, text, exports) and its state (rolled, picked, typed, pinned). A failure sits at the step where it happened and is flagged at the root; the rest of the tree still runs.
_Avoid_: result stream, roll result, output

**Run**:
One roll of one table or bundle; holds a step for each command it carried out, after any fallback rolls its inputs needed. It carries what a host needs to show it: the target's path and title, column, dice, modifier, total, row range, state, inputs and exports, but not the whole context.
_Avoid_: result, roll (as a noun)

**Step**:
One command carried out within a run. A generate's step holds its own list of runs, even when there is only one, so repeated rolls stay grouped. A deferred generate's step is marked unopened and has no runs until a person opens it. Slot and percent rolls sit inside the text step that uses them.
_Avoid_: node (when a run or a step is meant)

**Address**:
What identifies a run or step in a result tree: the chain, from the root down, of steps named by what they are (a generate by its target, others by their kind, numbered only when a body has several alike), run numbers (never reused or shifted when a run is removed), and rows named by their range. The same address names the same step across replays, and adding an unrelated command does not change it.
_Avoid_: path (reserved for rollables), node id, locator

**Recording**:
The per-address record of everything non-deterministic in a run — dice that fell and choices a human made (picked row, typed text, pin, opening a deferred generate, adding or removing a run). Of rolls thrown away by ignore or unique, only the one that counted is recorded. Picking a row also records a total within its range, rolled unless the person gives one, so `$roll` still has a value. Nothing derived is recorded; replaying a recording recomputes it.
_Avoid_: seed, trace, transcript, history

**Replay**:
Running a rollable with a recording: each step takes its dice or choice from the recording at its address, or rolls fresh, and says so, where there is none or the recorded roll is no longer allowed.

**Entry**:
A kept thing: one root run of a rollable — its rollable, inputs and recording — that outlives the roll and can be named, browsed, edited and partly regenerated by replay. An application that keeps something larger, such as a sector map, owns that structure itself and places rolled pieces inside it.
_Avoid_: record, sheet, artifact, document, thing, world/community (those are kinds of entry, named by their root rollable)

**Rolled / picked / typed / pinned** (node states):
How a node's outcome came to be: _rolled_ by dice; _picked_ — a human chose the row (its body still runs); _typed_ — a human replaced its text (row and body unchanged); _pinned_ — kept as-is when an ancestor is rerolled: it holds the row and the rows beneath it, even where the values that chose them have since changed, while text that shows a value still updates. Picking or typing pins the node. A pin whose address no longer exists after a reroll is removed.
_Avoid_: locked, frozen, overridden, forced

### Core and host

**Core**:
The rolling engine: it parses tables, rolls, replays and applies edits. It never reads files, waits for a person or prints.
_Avoid_: engine, library (see below)

**Host**:
An application that uses the core, such as the CLI or the web UI. It reads the table files, asks people questions, shows results and keeps entries.
_Avoid_: client, frontend, app

**Library**:
Every rollable the core loaded from the files a host gave it, together with a list of the problems found. A broken table is unavailable but does not stop the rest from loading; a generate that targets one is an error at that step. A library never changes: when tables are edited, the host loads a new one and replays. A host can look up any rollable in it without rolling.
_Avoid_: registry, collection, table root

**Starting point**:
A rollable worth beginning from, because rolling it rolls many others. A host works it out from what rolls what and lets a person correct it; it is not written in the table files.
_Avoid_: generator, entry point (an entry is a kept roll), root

**Outline**:
A result tree written as plain indented text, provided by the core; a host adds any styling.
_Avoid_: rendering, output

**Question**:
What the core hands back, with everything rolled so far, when it stops at a choice hint. There is only ever one, because later steps may depend on the answer. The host answers with a pick or by having the step rolled, either of which is recorded, and runs again; replay keeps the rest. A result with a question still open can be kept as an entry.
_Avoid_: prompt, callback
