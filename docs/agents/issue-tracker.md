# Issue tracker: Linear

Issues for this repo live in Linear — workspace **rpgbits**, team **Dev**,
project **Rolltables** (<https://linear.app/rpgbits/project/rolltables-a29b69a648f4>).
Use the `linear-rpgbits` MCP tools (`mcp__linear-rpgbits__*`) for all operations;
the other Linear MCP servers are denied in `.claude/settings.json`. Always scope
to `team: "Dev"` and `project: "Rolltables"`.

## Conventions

- **Create an issue**: `save_issue` with `title`, `team: "Dev"`, `project: "Rolltables"`,
  `description` (Markdown), optional `labels`. Omit `id`.
- **Read an issue**: `get_issue` with the identifier (e.g. `DEV-123`); pass
  `includeRelations: true` for blocking edges. Comments via `list_comments`.
- **List issues**: `list_issues` with `project: "Rolltables"`, plus `state`, `label`,
  `assignee` filters. Request `fields` explicitly (`title`, `description`, `labels`,
  `status`, `assignee`, `parentId`, `url`).
- **Comment**: `save_comment` with `issueId`.
- **Apply / remove labels**: `save_issue` with `labels` — it *replaces* the full set,
  so read current labels first and resend the union/difference.
- **Close**: `save_issue` with `state: "Done"` (or `"Canceled"` for won't-do).
  Workflow states: Backlog, Todo, In Progress, In Review, Done, Canceled, Duplicate.
- **Labels** are Dev-team labels; create missing ones with `create_issue_label`
  (`teamId` = Dev's UUID `edb714dd-b6df-4226-8a61-48709a6b3deb`).

Refer to issues by **title**, with the identifier/URL riding inside the link
(`[Title](url)`), never by bare `DEV-123`.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs
as feature requests; `/triage` reads this flag.)_

## When a skill says "publish to the issue tracker"

`save_issue` in project Rolltables.

## When a skill says "fetch the relevant ticket"

`get_issue` by identifier (plus `list_comments`).

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **sub-issues** as tickets.

- **Map**: one issue in project Rolltables labelled `wayfinder:map`, holding the
  Destination / Notes / Decisions-so-far / Not-yet-specified / Out-of-scope body.
- **Child ticket**: an issue with `parentId` = the map's identifier. Label
  `wayfinder:<type>` (`research` / `prototype` / `grilling` / `task`).
- **Blocking**: Linear's **native** relations — `save_issue` with `blockedBy: [...]`
  on the child (or `blocks` on the blocker). Visible in Linear's UI. A ticket is
  unblocked when every blocker is Done/Canceled.
- **Frontier query**: `list_issues` with `parentId` = map, open states only,
  `assignee: "null"`; then `get_issue … includeRelations: true` and drop any with
  an open blocker. First in map order (creation order) wins.
- **Claim**: `save_issue` with `assignee: "me"` — the session's first write.
- **Resolve**: `save_comment` with the answer, then `save_issue state: "Done"`, then
  append a context pointer (gist + link) to the map's Decisions-so-far via
  `save_issue patch` on the map.
