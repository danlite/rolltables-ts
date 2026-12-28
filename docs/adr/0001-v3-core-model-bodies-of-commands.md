---
status: accepted
date: 2026-08-16
---

# v3 core model: bodies of commands

v2 lets a row hold references and a bundle hold references, with two separate executors; values set inside a nested roll never flow back up (see `TODO.md` at the `v2` tag), and `[[@key:NdN]]` both stores and prints. For v3 (a clean break, with a v2→v3 converter) the model is: a **Table** is dice + rows + an optional table body; a **Row** is a range + a body; a **Bundle** is a named body; a **body** is one engine concept — an ordered list of **commands** — run sequentially by one executor. Exactly three command kinds: **text**, **generate**, **store**. A generate targets any rollable, by path or inline (table *or* bundle, identified by position), and carries the **export** declaration — the caller names which of the values the target run wrote (its stores, its own exports, its `$roll`) come up into its own context.

## Considered options

- **(A) Command lists** — as sketched in `packages/rolltables/src/next.ts` (at the `v2` tag). Chosen.
- **(B) v2 references + an `export` option** — same value flow but keeps store-and-print placeholders and the two executors; (A) with fewer commands.
- **(C) Generator language** (Perchance / Rant style: everything yields an object, full expression layer) — more general than the content needs; loses table-ness that ~90% of content relies on.

Also chosen: text is a command (not a field on the body), so extra results, bundle messages and row prose are one thing; a table has its own body so "evaluated once per roll regardless of row" stays a concept; export is caller-side (`next.ts`), not callee-declared, because PV procedures state what they need at the point of use.

## Consequences

- Rows run their commands **sequentially** (v2 evaluated a row's references in parallel); required for later commands to see earlier exports.
- No `if`/`loop`/`select` commands: branching lives in tables. Adding a fourth command later is cheap; adding a language is a one-way door.
- Converter is mechanical: row → `[text, …meta→generate, …inline→generate]`; bundle → `[extraResults→text?, …tables→generate]`; ref `store:` → `export`.
- Values move only when a command names them, and mistakes are errors rather than silent defaults (missing values, exporting from a repeated roll, nothing left to roll). v2 did the opposite in places, so some tables that roll today need an `export` added when converted. The rules themselves are in `CONTEXT.md`.
- Result shape, on-disk syntax and feature survival are decided in their own map tickets ([map: DEV-77](https://linear.app/rpgbits/issue/DEV-77)).
