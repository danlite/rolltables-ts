# rolltables-ts

TypeScript library + CLI for defining random tables in YAML and rolling on them.
Core package: `packages/rolltables` (`npm run cli`, `npm run roll -- <table>`, `npm run debug`, `npx tsc --noEmit`).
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
