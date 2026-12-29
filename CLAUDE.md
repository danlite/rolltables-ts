# rolltables-ts

TypeScript library + CLI for defining random tables in YAML and rolling on them.
npm workspaces: run `npm install` at the repo root, and `npm run check` there for type checking, linting and tests.

- `packages/core`: the engine. No Node or browser APIs; its tests go through `index.ts` only.
- `packages/cli`: rolling in the terminal. From the repo root: `npm run roll` searches, `npm run roll -- <table>` rolls once (`--climate=Hot` sets an input), `npm run check:files` lists problems in the tables, and `npm run check:tables` also rolls every row of the real tables. `-- --root=<folder>` points any of them elsewhere.
- `packages/browser`: rolling in the browser, for finding and rolling any table. From the repo root: `npm run browse` opens it at http://localhost:5210. It shows edits to the tables, and to the README in each folder, at once. It is never built into files, since those would hold private book text. `src/components/ui` comes from shadcn (Base UI).
- `packages/perilous-void`: the Perilous Void prep generator. So far only `src/schema.ts`: what it saves, and what it knows about each type of entity.

There is no build step; packages import each other's TypeScript.
Table content lives in the sibling repo `../rolltables-private/tables`, which is private: never copy book text here. How tables are written is in `docs/v3-syntax.md`.
The `v2` tag, in both repos, is the last commit with the version before this one and the converter between them.

The library is a prototype; see `TODO.md` for what comes next,
and `CONTEXT.md` for vocabulary.

## Agent skills

### Issue tracker

Issues live in Linear — workspace **rpgbits**, team **Dev**, project **Rolltables** — via the `linear-rpgbits` MCP tools. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), as Dev-team labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
