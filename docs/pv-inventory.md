# Perilous Void inventory

Deliverable for the wayfinder ticket [PV inventory](https://linear.app/rpgbits/issue/DEV-80/pv-inventory)
on the map [Rolltables v3 + Perilous Void prep generator](https://linear.app/rpgbits/issue/DEV-77).

**Status: scaffold.** The agent can't read the book, so this is split into two halves:

- **Agent-filled** — the book's section outline (from the publisher's public
  description) and everything visible in the 54 imported files under
  `rolltables-private/tables/perilous-void/`.
- **`TODO(book)`** — what only the book can answer: each section's generators
  and procedures, their inputs/outputs, and which are imported. Fill these in
  by skimming the book's headings; one line per generator is enough.

Sources for the section outline: publisher's product page
([itch.io](https://lampblack-brimstone.itch.io/the-perilous-void)); a reader's
[non-review](https://frank-mitchell.com/posts/perilous-void-nonreview/) for the
list of generators. Book: 168 pages, d10/d100 only.

## Legend

- **imported: yes** — a usable table exists in `perilous-void/`.
- **imported: stub** — the file exists but its rows are `TBD`.
- **imported: no** — nothing under `perilous-void/`.
- `→` — output of one generator consumed as input to another.

## 1. Overview

Explains the physical and social hierarchies that organize everything below.

- **Physical hierarchy** (publisher description): sector → star system →
  world/satellite → site. `TODO(book)`: confirm the exact levels and names.
- **Social hierarchy**: society → faction → community → NPC. `TODO(book)`: confirm.
- imported: n/a (no tables) — but the hierarchy is the shape of the prep
  generator's document, so record it exactly.

## 2. Setting Creation

Collaborative procedures: **Big Picture** method and **Frontier Snapshot** method
(star-system focus).

- `TODO(book)`: is this a procedure only, or are there tables (e.g. nature of
  FTL — the non-review mentions one)? Which of its outputs are inputs to sector
  creation (tech level? FTL nature? campaign frame)?
- Record sheet: *setting overview* (see §13).
- imported: no.

## 3. Sector Creation

Tables for star types, nebulae, anomalies; produces a sector chart.

- `TODO(book)`: list generators (sector size/shape? star placement? star type
  → ? nebulae, anomalies, routes?). Which sector-level outputs feed system
  creation (star type → system contents? "core" vs "frontier" system →
  population-center distribution — see §4)?
- Record sheet: *galactic sector chart*.
- imported: no.

## 4. System Creation

Procedures for star-system contents: population centers, satellites, asteroids,
gas giants, phenomena.

- **Population center type** — imported: partial.
  `pop-centers/core-system.yml` (d100 → one of 10 pop-center types) — the file
  name implies the distribution depends on the *system class* (core vs ?);
  `TODO(book)`: what other system classes exist and is there a table per class?
- **Population center types**, each meant to feed into a community (§9):
  - Deep Space Outpost — imported: yes (`pop-centers/deep-space-outpost.yml`
    → `community/outpost`).
  - Deep Space Station, Lunar Colony, Lunar Outpost, Orbital Outpost, Orbital
    Space Station, Planetary Colony, Planetary Outpost, Populated Moon,
    Populated Planet — imported: stub (all `TBD`). `TODO(book)`: which
    community type (§9) each maps to and what extra inputs each takes.
- **Satellites, asteroids, gas giants, phenomena** — `TODO(book)`: generators
  and how many/which are rolled per system. imported: no.
- Record sheet: *star system profile*.

## 5. World Creation

Procedures determining position, climate, size, type, gravity, atmosphere,
resources, environmental characteristics ("1,107,072,000 unique worlds").

- **Position → Climate** — imported: yes. `world/position-climate.yml`
  (d10 position: Close/Near/Far/Extreme, each with a nested d100 climate
  table that stores `temp` 1–5).
- **Generate Planet** — imported: yes (bundle). `world/generate-planet.yml`:
  position-climate → store `temp` → `climate-list` rolled with `total: temp`.
  This is the one place in the import where an output explicitly feeds a
  later input via context.
- **Climate → world type** — imported: partial. `world/climate/superhot.yml`
  (d100 → Barren/Arid/Volcanic/Metallic/Mixed); `cold`, `hot`, `supercold`,
  `temperate` are stubs. `TODO(book)`: confirm the climate×type matrix.
- **World type detail** — imported: stub (`world/type/{arid,barren,metallic,volcanic}.yml`
  are `TBD`). `TODO(book)`: what does each type table produce, and what other
  types exist for the other climates?
- **Size, gravity, atmosphere, resources, environmental characteristics** —
  imported: no. `TODO(book)`: list each table and its inputs (size → gravity?
  climate+size → atmosphere? type → resources?).
- **World Feature** — imported: yes (`world/world-feature.yml`, d100). Notable
  rows that reach *back* into earlier results: Binary ("generate another world
  of the same temperature and size"), Unexpectedly warmer/colder ("change
  climate by 1 step"), Shattered ("reduce atmosphere density and gravity by 1
  step"), Extreme weather ("atmosphere none/thin becomes medium"), Unstable
  Tides ("if no tide exists, re-roll"). See *Model observations* below.
- Record sheet: *world profile*.

## 6. Lifeform Creation

Microbial / simple / complex lifeforms; tables for physical form, size,
quantity, special features, evolutionary adaptations.

- `TODO(book)`: list generators; which world outputs (climate, atmosphere,
  gravity) are inputs? Does a sentient lifeform feed §7 Society?
- imported: no.

## 7. Society Creation

Social organization of a sentient species: technology level, condition,
political system.

- `TODO(book)`: list generators; inputs from §6 (species) and §3/§4?
  Outputs consumed by §8 factions / §9 communities (tech level surely)?
- imported: no.

## 8. Faction Creation

Classification, base, reach, goal, leader, assets, complicating factors.

- `TODO(book)`: inputs (society? sector?) and whether a faction's *base* is a
  community/site (a cross-reference to another generated thing) and its
  *leader* an NPC (§11).
- imported: no.

## 9. Community Creation

Seven community types — outpost, space station, colony, village, town, city,
megacity — each with resident roles and locations.

- **Outpost** — imported: yes, the most complete import.
  - `community/outpost.yml` (bundle): population `2d10×25` → Primary Function →
    Special Feature → Profile.
  - `community/outpost/primary-function.yml` (d100; Mining Outpost →
    `development/job/resource` as "Mining Resource"; Compound = roll twice).
  - `community/outpost/special-feature.yml` (d100).
  - `community/outpost/basic-inhabitant.yml` and `basic-location.yml` (d100;
    81–100 = "roll according to PRIMARY FUNCTION" → per-function tables under
    `primary-function/<function>/{inhabitant,location}.yml`, imported for all
    six functions). The chooser `primary-function/{inhabitant,location}.yml`
    is a `selectable` prompt — i.e. today the *human re-picks* the primary
    function that was already rolled upstream, because v2 can't pass it down.
- **Community Profile** — imported: yes. `community/profile.yml` (bundle:
  theme → appearance → complication) and `profile-aspect.yml` (pick one);
  `profile/{theme,appearance,complication}.yml` (d100 each; complication's
  first rows defer to `problem/*`).
- **Community Problem** — imported: yes. `community/problem.yml` (d10 →
  Disaster/Threat/Shortage) and `problem/{disaster,threat,shortage}.yml`.
  `TODO(book)`: is Problem part of community creation or of §10 developments?
- **Space station, colony, village, town, city, megacity** — imported: no.
  `TODO(book)`: does each have the same shape as outpost (population, primary
  function/type, special feature, profile, inhabitants, locations)? Which
  §4 pop-center type maps to which community type?
- Record sheet: *site profile* (presumably a community). `TODO(book)`: confirm.

## 10. Development Creation

"Situations, incidents, encounters, events, offers, and discoveries", plus job
generation.

- **Event** — imported: yes. `development/event.yml` (d100 → event + one of
  three inline prompt tables each; 69–100 = roll twice).
- **Job** — imported: partial. Only `development/job/resource.yml` (a simple
  list, also used by Mining Outpost). `TODO(book)`: the job procedure and its
  other tables; inputs (community? faction? NPC as patron?).
- **Situations, incidents, encounters, offers, discoveries** — imported: no.
  `TODO(book)`: list each and its inputs (community/site? world?).

## 11. NPC Creation

Archetype, occupation, motivation, personality traits.

- `TODO(book)`: list tables; inputs (community's inhabitant role → occupation?
  faction membership?); is NPC an independent generator or always nested under
  a community/faction/development?
- imported: no (the outpost inhabitant tables in §9 give roles, not NPCs).

## 12. Additional Tables

Sensory details; technobabble; names for systems, planets, settlements,
factions, NPCs.

- `TODO(book)`: list. Names are probably inputs to every record sheet.
- imported: no.

## 13. Record Sheets

Five printable sheets: **setting overview**, **galactic sector chart**,
**site profile**, **star system profile**, **world profile**.

- These are the book's own notion of *kept things* — the closest thing to a
  spec for what the prep generator's entries look like. `TODO(book)`: list the
  fields on each sheet (that is the entry's shape) and which sheet references
  which (sector chart → system profiles → world profiles → site profiles?).
- imported: n/a.

## Feeding graph visible in the import today

```
pop-centers/core-system ─→ deep-space-outpost ─→ community/outpost
                                                   ├─ [[@pop:2d10*25]]
                                                   ├─ primary-function ─(Mining)→ development/job/resource
                                                   │     └─(should feed, but doesn't)→ basic-inhabitant / basic-location
                                                   │                                    └─ primary-function/<fn>/{inhabitant,location}
                                                   ├─ special-feature
                                                   └─ profile ─→ theme, appearance, complication ─→ problem/{disaster,threat,shortage}

world/generate-planet ─→ position-climate ─(store temp)→ climate-list[total: temp] ─→ climate/<c> ─→ type/<t>
world/world-feature (standalone; several rows modify climate / atmosphere / gravity rolled elsewhere)
development/event (standalone)
community/problem (standalone; also reached from profile/complication)
```

## Model observations (for the v3 tickets)

Facts from the import that later map tickets should not lose:

1. **Output → input across generators is real and mostly unexpressed.**
   Only `generate-planet` passes a value (`temp`) forward. Outpost's primary
   function *should* select the inhabitant/location tables but instead v2
   re-asks the human via `selectable`. Relevant to *Context & value flow
   semantics* and *Entry nesting & cross-references*.
2. **Some rows modify earlier results** (World Feature: climate ±1 step,
   atmosphere/gravity −1 step, "atmosphere none/thin becomes medium",
   "generate another world with the same temperature and size", "if no tide,
   re-roll"). The v3 model has no command for *adjust a value already
   produced*; either the content encodes these as text (as today) or the model
   needs a way to express modifiers/derived fields. Relevant to *Which v2
   features survive*, *Result shape*, and the fog item on dependents of
   rerolled values.
3. **"Roll twice, combine / ignoring X" is everywhere** (11 of the 54 files):
   `rollCount: 2, unique: true, ignore: [...]` on a self-reference. Must
   survive migration.
4. **Inline tables are used for per-row detail** (`position-climate` nested
   climate tables; `event`'s three-prompt tables) — the "2 files use inline
   tables" from the v2 inventory are both here.
5. **Human choice is a first-class step** (`selectable` on position-climate:
   "choose or roll the position"). Matches the *picked* node state in
   ADR-0002.
6. **The book's record sheets are entry kinds**: setting, sector, system,
   world, site. A prep-generator entry likely corresponds to one sheet, and
   sheets nest (system contains worlds contains sites).
7. **Import coverage**: 54 files — 4 bundles, 17 stubs (`TBD`), 33 usable
   tables. Sections 2, 3, 6, 7, 8, 11, 12 have nothing imported; §4/§5 are
   mostly stubs; §9 (outpost only) and §10 (event only) are the usable core.
