# TODO

## Next goal: remove warts and clean up concepts

The library is a prototype. The WIP landed in `6f9e319` (inline tables, bundle
extra results, CLI) as-is, with the least churn. The next body of work is
cleaning up the concepts below, then designing the command-based model that
`packages/rolltables/src/next.ts` sketches. Vocabulary lives in `CONTEXT.md`.

The Perilous Void tables in `rolltables-private` are exploration for that
redesign; nothing needs to hang on them working under the current model.

## Model / concept warts (redesign fodder)

- **Context doesn't flow up from nested rolls.** Values set by placeholders
  inside an inline table or a `path:` reference never reach the triggering row
  or the enclosing bundle (`RegisteredBundle.roll` reads only the top-level
  row's context). `perilous-void/world/generate-planet` doesn't work because
  of this. `next.ts`'s `export` is the sketch of a fix.
- **`@names` in extra results are decorative.** `evaluatePlaceholders` computes
  them (`extraResults.results`) but nothing reads them into context.
- **`GenericResult = RollResult | BasicResult`** exists solely to push a
  bundle's extra results into the result stream as a text-only entry. Guards
  are ad hoc and inconsistent (`'row' in r` vs `'table' in r`). Either wrap
  bundle output (`BundleResult {bundle, extraResults?, tableResults}`) so the
  stream stays homogeneous, or name the union properly (`TextResult` /
  `Result`) with one `isRollResult` guard.
- **A row's follow-on references are called `meta`** in code (`TableRow.meta`,
  `evaluateMeta`, `evaluatedMeta`). Glossary term is *reference*.
- **Inline tables have no real identity.** Registered as `<dir>/__inline`; two
  inline tables in the same directory collide on identifier.
- **Merging context across `rollCount > 1`** is last-write-wins
  (`RegisteredBundle.roll` TODO).
- **Core is CLI-aware.** Selectable-table prompting is gated on
  `process.env.ROLLTABLE_CLI` inside `RegisteredTable.roll` (`// TODO: only in
  context of CLI`); should be injected.

## Hygiene

- Jest fails to run on `main` (ESM/`chalk` transform); only `dice.test.ts`
  exists — no coverage of tables, bundles, inline tables, or context.
- Commented-out `console.log`s left in the WIP.
- `rolltables-ui` / `rolltables-react` packages are empty shells.
- `next.ts` is a prototype living in `src/` and gets built into `dist/`.
