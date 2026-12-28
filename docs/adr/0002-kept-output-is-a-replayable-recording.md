---
status: accepted
date: 2026-08-17
---

# Kept output is a replayable recording, not a saved result

The Perilous Void prep generator keeps what it generates (worlds, communities, …) as persistent, editable, partly regenerable **entries**. The obvious design — save the result tree and edit it in place — goes stale as soon as one node is rerolled, because v3 context flows between commands (`climate` stores `temp`; `climate-list` is picked by `total: temp`): the rerolled node changes `temp` but the saved dependent keeps its old row, so we would need dependency tracking or staleness UI. Instead an entry is `{id, name, root rollable, inputs, recording, contentVersion}`, where the **recording** holds only the non-deterministic parts of a run — the dice that fell and the human's choices (picked row, typed text, pin, opening a deferred generate) — keyed by node **address**. Displaying or editing an entry means **replaying** the root with the recording; every derived value (modifiers, `total:`, exports, placeholders) is recomputed, so dependents are correct by construction. Rerolling a node erases its subtree's entries (respecting pins) and replays; entries whose address no longer exists are pruned; new addresses roll fresh. Core owns the result tree, the recording format, replay, and the edit operations (`reroll`/`pick`/`type`/`pin`, and `open` for a deferred generate); hosts (UI, CLI) own persistence, ids, names and rendering.

## Considered options

- **(i) Save outcomes** — persist the result tree; edits mutate it. Simple to read, but stale after any reroll upstream of a context read; needs a "re-run dependents" rule that no surveyed product gets right (`docs/research/similar-products.md`, branch `research/similar-products`).
- **(ii) Save the recording, replay** — chosen. Tiny to store; dependents never stale; hand-pick and typed overrides are just more entries in the same recording.
- **(b) Schema'd entities per kind** (a *World* with typed fields) — pushes content knowledge into the app and loses per-value provenance; rejected. Kinds are just the root rollable.

## Consequences

- The engine must be **deterministic** given content + inputs + recording: dice is its only random operation and is routed through the recording; bodies and rows are ordered so addresses are stable. No other randomness, no time, no unordered iteration.
- **Inputs** on an entry are the values a person supplied for what the root rollable declares it needs. An input filled by its fallback is not an entry input: the fallback's dice are in the recording like any others, so replay recomputes it.
- **Opening a deferred generate** is a recorded choice but does not pin. Replay opens it again with the context it would then have; rerolling an ancestor clears it like the rest of the subtree.
- **Content drift** (tables edited after saving) can move addresses; entries carry a `contentVersion` so replay can warn or diff rather than silently change. A cached tree may be stored for display but is never authoritative.
- A **typed** override replaces a node's text only; the chosen row's body still runs and exports. A fully custom node with no row behind it is not supported (would break `total: temp` downstream); model it as pick + type if needed.
- Nesting between entries (a system that contains worlds) and storage are decided in their own map tickets ([map: DEV-77](https://linear.app/rpgbits/issue/DEV-77)).
