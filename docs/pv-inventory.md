# Perilous Void inventory

Deliverable for the wayfinder ticket [PV inventory](https://linear.app/rpgbits/issue/DEV-80/pv-inventory)
on the map [Rolltables v3 + Perilous Void prep generator](https://linear.app/rpgbits/issue/DEV-77).

**Status: resolved.** Three sources: the publisher's public description, the
54 imported YAML files, and the **Campaign Dossier** PDF (the book's five
record sheets, read directly). The sheets pin down the entry shapes and the
hierarchy — the parts the blocked map tickets need. Remaining `TODO(book)`
lines are per-section generator lists for content not yet imported; no open
map decision waits on them, so they fill in naturally as content is imported.

Sources for the section outline: publisher's product page
([itch.io](https://lampblack-brimstone.itch.io/the-perilous-void)); a reader's
[non-review](https://frank-mitchell.com/posts/perilous-void-nonreview/) for the
list of generators; the **Campaign Dossier** PDF (five record sheets) for
§1 and §13 and the attribute sets in §4/§5/§9. Book: 168 pages, d10/d100 only.

## Legend

- **imported: yes** — a usable table exists in `perilous-void/`.
- **imported: stub** — the file exists but its rows are `TBD`.
- **imported: no** — nothing under `perilous-void/`.
- `→` — output of one generator consumed as input to another.

## 1. Overview

Explains the physical and social hierarchies that organize everything below.

- **Physical hierarchy** (confirmed by the record sheets): **setting → sector
  (10×10 hex chart) → system (a hex: star + up to 16 satellites across 10
  orbital positions) → world (a satellite: up to 20 regions/sites) → site (up
  to 24 areas)**. Each sheet names its parent: system and world carry
  `Subsector/Hex #`, a site carries `Host`.
- **Social hierarchy**: interstellar species/societies (up to 6, with a
  relations diagram) → factions (*faction presence* is recorded per system) →
  communities (= site classifications) → NPCs. `TODO(book)`: confirm the
  society→faction→NPC chain in the procedures.
- imported: n/a (no tables) — but the hierarchy is the shape of the prep
  generator's document.

## 2. Setting Creation

Collaborative procedures: **Big Picture** method and **Frontier Snapshot** method
(star-system focus).

- Outputs (per the Setting Overview sheet): **campaign frame**, **jump tech**
  (the nature of FTL), **interstellar species**, **interstellar societies &
  relations** (up to 6 societies, pairwise relations).
- `TODO(book)`: which of these are tables vs. pure procedure, and which feed
  sector creation.
- Record sheet: *setting overview* (see §13).
- imported: no.

## 3. Sector Creation

Tables for star types, nebulae, anomalies; produces a sector chart.

- `TODO(book)`: list generators (sector size/shape? star placement? star type
  → ? nebulae, anomalies, routes?). Which sector-level outputs feed system
  creation (star type → system contents? "core" vs "frontier" system →
  population-center distribution — see §4)?
- The Sector Chart sheet is a 10×10 hex grid (`0101`–`1010`) plus a *hex # →
  contents* list — a sector is a bag of hexes, each holding a system or other
  contents (nebulae, anomalies).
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
- System Profile sheet facts: a system = star (name, type) + **# of
  satellites** (list of up to 16), each satellite in one of **10 orbital
  positions** banded *close* (1–2) / *near* (3–5) / *far* (6–8) / *extreme*
  (9–10) — exactly the d10 bands of `world/position-climate.yml` — plus
  **faction presence** (a cross-reference to §8) recorded at system level.
- Record sheet: *star system profile*.

## 5. World Creation

Procedures determining position, climate, size, type, gravity, atmosphere,
resources, environmental characteristics ("1,107,072,000 unique worlds").

- The World Profile sheet fixes the attribute set: **classification**
  (planet/moon), **type** (barren, frozen, arid, oceanic, arboreal, earthlike,
  volcanic, metallic), **position** (close/near/far/extreme), **climate**
  (superhot/hot/temperate/cold/supercold), **size** (tiny→huge, with diameter
  bands), **gravity** (zero/low/moderate/heavy/crushing), **atmosphere**
  (density none→superdense, composition toxic/corrosive/flammable/delicate
  mix), **water %** (none→maximal), **resources** (none→ultra-rich), **life**
  (none/microbial/simple/complex → §6), plus up to 20 **regions/sites**
  (each → a Site Profile, §9).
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
  are `TBD`); the sheet's other four types (frozen, oceanic, arboreal,
  earthlike) have no files — presumably reached from the stub climates.
  `TODO(book)`: what each type table produces; the climate×type matrix.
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
- The Site Profile sheet's **classification** list: outpost, space station,
  colony, village, town, city, megacity (town/city/megacity each with a
  *district* sub-option), plus **region**, **ruin**, **other** — a *site* is
  broader than a community, and large communities decompose into districts.
  A site has a **host** (the world/station it sits on), free-form **tags**,
  and up to 24 **areas** — the inhabitant/location tables populate areas.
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

All five sheets read from the Campaign Dossier PDF. These are the book's own
notion of *kept things* — the closest thing to a spec for the prep generator's
entries.

- **Setting Overview** — campaign frame; jump tech; interstellar species;
  interstellar societies & relations (relations diagram, 6 numbered slots);
  notes.
- **Sector Chart** — sector #; 10×10 hex grid (`0101`–`1010`); *hex # →
  contents* list.
- **System Profile** — system name; **subsector/hex #** (→ Sector Chart);
  star name; star type; # of satellites; **faction presence**; orbit diagram,
  positions 1–10 banded close/near/far/extreme; satellite/feature list 1–16
  with notes.
- **World Profile** — world name; **subsector/hex #** (→ Sector Chart); map
  scale; classification; position; climate; size (+ diameter); gravity;
  atmosphere (density + composition); water %; resources; life; two blank
  hex-globe maps; **regions/sites list 1–20** (→ Site Profiles);
  features/notes.
- **Site Profile** — site name; **host** (→ World/System Profile); map scale;
  classification (incl. districts, region, ruin, other); tags; square-grid
  map; **areas list 1–24**; features/notes.

Reference chain: sector hexes → system profiles → satellite list → world
profiles → regions/sites → areas; faction presence hangs off systems;
species/societies live on the setting sheet.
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
   world, site (full fields in §13). Sheets nest by one-to-many lists
   (sector: 100 hexes; system: 16 satellites; world: 20 sites; site: 24
   areas) and *reference* rather than embed each other (hex #, host).
7. **Import coverage**: 54 files — 4 bundles, 17 stubs (`TBD`), 33 usable
   tables. Sections 2, 3, 6, 7, 8, 11, 12 have nothing imported; §4/§5 are
   mostly stubs; §9 (outpost only) and §10 (event only) are the usable core.
8. **Cross-references between entries are on the sheets themselves**: a
   system's *faction presence*, a site's *host*, a world's *subsector/hex #*.
   Direct input to *Entry nesting & cross-references*.
9. **Three of the five sheets are maps** (sector hex chart, world hex globes,
   site square grid) — the book's kept output isn't just rolled text. The UI
   ticket must decide whether maps are drawn by hand, generated, or omitted
   in v1.
