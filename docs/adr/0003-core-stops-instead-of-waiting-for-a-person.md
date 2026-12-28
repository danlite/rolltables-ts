---
status: accepted
date: 2026-12-27
---

# The core stops and is run again; it never waits for a person

Some tables carry a **choice hint**: a person should be offered the choice of row. v2 prompts in the terminal from inside the roll, switched on by an environment variable, so every roll is async and the core depends on a terminal library. In v3 the core never asks. When a **host** wants to be asked, the run stops at the first choice hint and returns everything rolled so far plus one **question**. The host shows it however it likes, records the answer (a pick, or rolling the step) and runs again; **replay** ([ADR-0002](0002-kept-output-is-a-replayable-recording.md)) reproduces everything up to that point. Loading, rolling, replaying and editing are therefore plain synchronous functions that work the same in a terminal and a browser.

## Considered options

- **(i) The core calls the host and waits** (v2's approach, as an async callback). Reads naturally in a terminal, but every roll has to be able to pause even when nobody is asked anything, and a half-answered roll exists only in memory.
- **(ii) Always roll through, and change rows afterwards.** Simplest, and still available: the host chooses for each roll whether to stop. Not enough alone, because the CLI's use is choosing as you go.
- **(iii) Stop and run again** (chosen). Reuses replay, which has to exist anyway.

## Consequences

- One question at a time: later steps may depend on the answer.
- "Just roll it" must be recorded like any roll, or the next run would stop at the same place.
- A half-answered roll is an ordinary recording, so it can be kept and finished later. Edits can stop in the same way.
- Each answer replays the whole run from the root. Rolls are small, so this is cheap: across all the real tables, no replay took more than about a millisecond on a laptop.
- The host reads files and hands the core their paths and text; the core parses them all at once. Parsing the whole collection (1,863 files) took about 0.13 seconds in Node on a laptop, so there is no build step and no table-by-table loading.
