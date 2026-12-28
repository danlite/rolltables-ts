# rolltables-ts

TypeScript library + CLI for defining random tables in YAML and rolling on them.
npm workspaces: run `npm install` at the repo root, and `npm run check` there for type checking, linting and tests.

- `packages/rolltables`: v2, the version that rolls today. From that folder: `npm run cli`, `npm run roll -- <table>`, `npm run debug`. Fixes only; it is deleted at the switch to v3.
- `packages/core`: the v3 engine. No Node or browser APIs; its tests go through `index.ts` only.
- `packages/cli`: v3 in the terminal. From the repo root: `npm run roll` searches, `npm run roll -- <table>` rolls once (`--climate=Hot` sets an input), `npm run check:files` lists problems in the tables, and `npm run check:tables` also rolls every row of the real tables. `-- --root=<folder>` points any of them elsewhere, such as `../rolltables-private/tables-v3`.
- `packages/browser`: v3 in the browser, for finding and rolling any table. From the repo root: `npm run browse` opens it at http://localhost:5210. It reads `../rolltables-private/tables-v3` until the switch, and shows edits to the tables at once. It is never built into files, since those would hold private book text. `src/components/ui` comes from shadcn (Base UI).
- `packages/converter`: `npm run convert` writes v3 versions of the v2 tables to `../rolltables-private/tables-v3`, with a report in `v3-conversion/`, and copies each folder's `README.md` (which names its book or chapter, and is edited in `tables`) across; `npm run compare` rolls both and lists where they differ. Until the switch, `npm run check:tables` does both and checks the result. Deleted with v2.

There is no build step; packages import each other's TypeScript.
Table content lives in the sibling repo `../rolltables-private/tables`.

The library is a prototype; see `TODO.md` for the current goal and wart list,
and `CONTEXT.md` for vocabulary.

## Agent skills

### Issue tracker

Issues live in Linear — workspace **rpgbits**, team **Dev**, project **Rolltables** — via the `linear-rpgbits` MCP tools. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), as Dev-team labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
