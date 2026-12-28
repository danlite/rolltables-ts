---
status: accepted
date: 2026-08-17
---

# Kept output is a replayable recording, not a saved result

A host can keep what it rolls (a world, a community, …) as a persistent, editable, partly regenerable **entry**. The obvious design — save the result tree and edit it in place — goes stale as soon as one node is rerolled, because v3 context flows between commands (`climate` stores `temp`; `climate-list` is picked by `total: temp`): the rerolled node changes `temp` but the saved dependent keeps its old row, so we would need dependency tracking or staleness UI. Instead an entry is `{id, name, root rollable, inputs, recording, contentVersion}`, where the **recording** holds only the non-deterministic parts of a run — the dice that fell and the human's choices (picked row, typed text, pin, opening a deferred generate, adding or removing a run) — keyed by node **address**. Displaying or editing an entry means **replaying** the root with the recording; every derived value (modifiers, `total:`, exports, placeholders) is recomputed, so dependents are correct by construction, except where a person has pinned them. Rerolling a node erases its subtree's entries (respecting pins) and replays; recorded items whose address no longer exists because of that edit are pruned, while those orphaned by a change to the tables are kept and reported for the host to deal with; new addresses roll fresh. Core owns the result tree, the recording format, replay, and the edit operations (`reroll`/`pick`/`type`/`pin`, `open` for a deferred generate, and adding or removing a run); hosts (UI, CLI) own persistence, ids, names and rendering.

## Considered options

- **(i) Save outcomes** — persist the result tree; edits mutate it. Simple to read, but stale after any reroll upstream of a context read; needs a "re-run dependents" rule that no surveyed product gets right (`docs/research/similar-products.md`, branch `research/similar-products`).
- **(ii) Save the recording, replay** — chosen. Tiny to store; dependents never stale; hand-pick and typed overrides are just more entries in the same recording.
- **(b) Schema'd entities per kind** (a *World* with typed fields) — pushes content knowledge into the app and loses per-value provenance; rejected. Kinds are just the root rollable.

## Consequences

- The engine must be **deterministic** given content + inputs + recording: dice is its only random operation and is routed through the recording; bodies and rows are ordered so addresses are stable. No other randomness, no time, no unordered iteration.
- **Inputs** on an entry are the values a person supplied for what the root rollable declares it needs. An input filled by its fallback is not an entry input: the fallback's dice are in the recording like any others, so replay recomputes it.
- **Opening a deferred generate** is a recorded choice but does not pin. Replay opens it again with the context it would then have; rerolling an ancestor clears it like the rest of the subtree.
- **Addresses name steps by what they are, not by position**: a generate by its target path, other commands by kind, rows by range. Existing tables are mostly edited by adding or rewiring links, which would shift every later position. Renaming a target still orphans what was recorded under it.
- **A pin holds rows, not dice.** A row chosen by `total:` has no dice to keep, so pinning records the row itself, and those beneath it, as a human choice. A kept entry can therefore contradict itself (an adaptation for low gravity on a world rerolled to high gravity) because a person asked for that.
- **A reroll of something with no dice of its own goes to what decided it.** A run whose row was chosen by `total:`, with nothing rolled beneath it, has nothing to forget, so the value's own roll is made again, and everything else that reads the value changes with it. A pinned value stays.
- **A reroll can remove pins** when the pinned address no longer exists. Core reports which pins would go before the reroll is applied, so the host can warn.
- **Runs can be rerolled, added or removed one at a time** under a generate that sets a roll count. Such a generate cannot export, so nothing outside it depends on how many runs there are. Run numbers are never reused, and `unique` still applies to a new or rerolled run.
- **Content drift** (tables edited after saving) can still orphan addresses; entries carry a `contentVersion`, a label for the version of the tables used, such as a git commit. The host supplies it and core stores it without interpreting it. Fingerprinting each table was rejected as more than the need: replay already reports what no longer fits. A cached tree may be stored for display but is never authoritative.
- A **typed** override replaces a node's text only; the chosen row's body still runs and exports. A fully custom node with no row behind it is not supported (would break `total: temp` downstream); model it as pick + type if needed.
- **An entry is one roll, not a document.** The generic UI saves entries as they are. The Perilous Void prep generator keeps a setting of its own (sector map, systems, satellites, notes) and places rolled pieces inside it; how those contain or refer to each other is the app's business, not core's. Entries therefore don't nest. Decided in [Entry storage](https://linear.app/rpgbits/issue/DEV-94).
