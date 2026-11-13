# Medieval theme — design

## Intent

The fork is becoming a fast medieval RTS: capitals, castles and pixel-art
buildings that look like the landmark art. The remaining modern pieces —
nukes, missile silos, anti-missile SAMs, factories with trains — break that.
Remove the nukes and give their role (hitting a big empire, defending against
it, a late-game equaliser) to medieval buildings, and reskin industry.

## Goals

- No nukes anywhere in play: no Atom/Hydrogen bomb, MIRV, missile silo,
  mushroom clouds, fallout, or land turned to water.
- Four medieval replacements (user-approved set):
  - **Trebuchet** — building that hurls a **Boulder** at a nearby target.
  - **Archer Tower** — shoots down boulders and fires at enemy boats.
  - **Stone Walls** — cheap, short-range, strong border defence.
  - **Plague** — top-tier strike that drains one player's troops over time.
- **Market & wagons** — the Factory/train/railroad reskinned (same rules).
- Every player-visible name and description is medieval (`en.json`), and
  each new piece has pixel art in the existing style
  (`src/client/hud/{structureArt,unitArt}.ts`, `scripts/genArtAtlases.ts`).
- Capital tiers 3–5 unlock the new pieces, so the tech race still matters.
- AI nations build and use the new pieces.

## Non-goals

- New combat systems beyond what's listed (no siege camps, no cathedrals —
  considered and not picked).
- Renaming internal identifiers (`UnitType.AtomBomb` etc. stay; see
  Approaches).
- Balance tuning beyond sensible first numbers.

## Anti-goals

- A medieval game where something still explodes like a nuke, leaves
  fallout, or deletes land.
- Breaking saved games / replays / the tutorial.
- AI nations that never use the new pieces, or that still try to "nuke".

## Approaches considered

1. **Repurpose existing unit types (picked — Claude's call; the user handed
   over the how).** Internal names stay; names, art, numbers and some
   behaviour change. Least code; AI, tutorial, snapshots and replays keep
   working. Cost: internal names lie (`AtomBomb` = boulder), documented in
   one mapping table.
2. **New unit types, nukes disabled.** Clean names, but AI attack/defence
   logic, tutorial and every type list rebuilt — several times the work.
3. **Rename everything internally.** Breaks snapshots/replays/wire format for
   no player-visible gain.

## Decided after review

- **Always on** (user): no lobby toggle; nukes are gone from the fork. No
  medieval/modern branches. With capitals off, everything is buildable
  without tier gating, as Port and SAM are today.
- **Old replays / saved games only need to load** (Claude's call): they will
  not replay identically, since repurposed types behave differently. No
  version gate. The server's winner replay only covers games that ran on the
  current build.
- **Plague launches from the capital** (Claude's call): no Trebuchet needed —
  tier 5 and the gold. With capitals off it launches from any owned tile
  (the player's own land). It bypasses `nukeSpawn`'s silo selection; the
  60-tile Boulder range check applies to Boulders only.
- **One Plague per target at a time** (Claude's call): launching at a player
  who is already infected is refused (can't build). Per-target state lives in
  the Plague execution, which is snapshotted like other executions.

## Mapping (approach 1)

| Internal type | Becomes | Behaviour |
|---|---|---|
| `MissileSilo` | **Trebuchet** | launches Boulders; reload as today |
| `AtomBomb` | **Boulder** | see below |
| `HydrogenBomb` | — | always disabled (`isUnitDisabled` true) |
| `MIRV` | **Plague** | see below |
| `MIRVWarhead` | — | no longer spawned |
| `SAMLauncher` | **Archer Tower** | intercepts Boulders; shoots enemy boats |
| new `Walls` | **Stone Walls** | see below |
| `Factory` / `Train` | **Market** / **wagons** | same rules; art + names; railroads drawn as dirt roads |
| `Capital` | Capital | its SAM part intercepts Boulders (unchanged code) |

## Behaviour

**Boulder** (launched from a Trebuchet):
- Range: target must be within **60 tiles** of a ready Trebuchet
  (`nukeSpawn` picks the nearest in-range one; none → can't build).
- Blast: magnitude about `{ inner: 3, outer: 6 }`. Destroys units/buildings
  in the outer radius and kills troops there (existing troop-loss path),
  **does not** relinquish tiles, convert land to water, add fallout, or
  record nuke-impact layers.
- Alliances/relations react as for an atom bomb today (attacking an ally
  still breaks the alliance).
- Cost first guess: 150k (atom bomb is 750k).

**Archer Tower** (SAM Launcher):
- Intercepts Boulders like the SAM does today; range at level 1 about 30
  tiles, growing with level (scaled-down `samRange`).
- Also fires arrows (the existing `ShellExecution`) at enemy transport and
  warships within its range, rate like the commented-out Defense Post
  shelling.

**Stone Walls** (new `UnitType.Walls`, structure):
- Gives the Defense Post attack bonus (`defenderHasDefenseNearby`) within
  **15 tiles**, with a stronger bonus than a post (first guess ×1.5 of the
  post's defense/speed multipliers).
- Cheap: 25k, scaling like Defense Post. Tier 2.

**Plague** (MIRV):
- Targeted at a player (as MIRV is today). No missile flight or warheads:
  over **300 ticks (30 s)** the target loses troops each tick, totalling
  about **40% of their troops at launch**, spread across the period.
  Allies of the launcher and the launcher are never hit. Can't be
  intercepted (it's a disease) — Archer Towers don't help.
- Cost: today's MIRV cost (very expensive, rising per use). Tier 5.
- Map shows a sickly green tint over the target's territory while active.

**Market & wagons**: rules unchanged. Railroads render as brown dirt road
(render-settings/railroad colours), trains use the existing wagon art.

**Hydrogen Bomb**: always disabled, removed from build menus, toolbar and
help; AI never considers it.

## Capital tier ladder (replaces the nuke tiers)

| Tier | Unlocks |
|---|---|
| 1 | City, Defense Post |
| 2 | Port, Market (Factory), Stone Walls |
| 3 | Archer Tower, Trebuchet + Boulder |
| 4 | Warship |
| 5 | Plague |

## AI nations

- Structure behaviour builds Trebuchets / Archer Towers / Walls where it
  builds silos / SAMs / posts today.
- Nuke behaviour only targets tiles within Boulder range of one of its
  Trebuchets; no hydrogen bombs.
- MIRV behaviour fires Plague at the same kind of target (runaway leader).

## Tutorial

The onboarding tutorial's final step (capture the nation's silo, fire an
atom bomb) becomes: capture the Trebuchet, hurl a Boulder. Its text changes
to match; the target must be within Boulder range of that Trebuchet.

## Visuals & text

- Pixel art: Trebuchet (replaces silo sprite), Archer Tower (replaces SAM
  sprite), Stone Walls (new column), Boulder (atom bomb unit sprite), Plague
  icon for menus, Market (factory sprite) and wagons (already wagons).
- Boulder impact: a dust puff instead of the nuke explosion FX; no mushroom
  cloud, no nuke telegraph rings beyond the small target circle.
- `en.json`: unit names, build-menu descriptions, help modal, tutorial,
  event messages ("atom bomb detonated" → "boulder hit") — English only.

## Constraints

- Engine determinism; engine changes need tests.
- Internal `UnitType` strings unchanged (snapshots, replays, wire).
- New `UnitType.Walls` added at the end of the enum and packed-type list
  (same path as `Capital`).
- Only `en.json` is edited for text.

## Left to the builder

- Exact numbers (ranges, damage, costs) beyond the first guesses above.
- How the plague tint is drawn and how the boulder impact FX looks.
- Order of work.
