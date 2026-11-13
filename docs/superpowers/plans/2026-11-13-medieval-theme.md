# Medieval Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace nukes with medieval pieces (Trebuchet + Boulder, Archer Tower, Stone Walls, Plague), reskin Factory/trains as Market/wagons, and make every player-visible name medieval — always on.

**Architecture:** Repurpose the existing unit types (internal names unchanged): `MissileSilo`=Trebuchet, `AtomBomb`=Boulder, `SAMLauncher`=Archer Tower, `MIRV`=Plague, `Factory`/`Train`=Market/wagons; `HydrogenBomb` permanently disabled. One new structure, `UnitType.Walls`. Art comes from the existing pixel-art pipeline (`structureArt.ts`, `unitArt.ts`, `scripts/genArtAtlases.ts`).

**Tech Stack:** TypeScript, Zod, Vitest, Lit, WebGL2 shaders.

**Spec:** `docs/superpowers/specs/2026-11-13-medieval-theme-design.md`

## Global Constraints

- Always on: no lobby flag, no medieval/modern branching.
- Internal `UnitType` strings unchanged; `UnitType.Walls = "Walls"` appended at the end of the enum, of `PACKED_UNIT_TYPES` (index 18) and of the client `ALL_UNIT_TYPES`.
- Engine deterministic; engine changes need tests (`tests/`, `setup()` from `tests/util/Setup.ts`).
- Text: English only, `resources/lang/en.json`, keys stay sorted (`tests/EnJsonSorted.test.ts`).
- Old replays/saves need only load, not replay identically.

| Value | Spec number |
|---|---|
| Boulder range from a ready Trebuchet | 60 tiles (manhattan) |
| Boulder magnitude | `{ inner: 3, outer: 6 }` |
| Boulder cost | 150_000 |
| Archer Tower range | `24 + 6 * level`, max 60 |
| Archer arrows | one `ShellExecution` per 100 ticks at nearest enemy TransportShip/Warship in range |
| Walls range / bonus | 15 tiles; defense and speed bonus ×1.5 of a Defense Post's |
| Walls cost | `min(125_000, (n + 1) * 25_000)`; tier 2; build time = Defense Post's |
| Plague | 300 ticks; total drain = 40% of target troops at launch; one per target; never hits launcher, teammates or allies |
| Tier ladder | 1 City, DefensePost · 2 Port, Factory, Walls · 3 SAMLauncher, MissileSilo, AtomBomb · 4 Warship · 5 MIRV |

## Review Focus

1. **Boulder on a tile with no owner / on water** — no land lost, no fallout, no water conversion, nothing throws. (Task 2 test.)
2. **Plague target dies or is conquered mid-drain** — execution ends cleanly, no negative troops. (Task 3 test.)
3. **Second Plague at an infected player** — refused (`canBuild` false), no gold spent. (Task 3 test.)
4. **AI nations with only far targets** — they don't spam failing Boulder launches; `canBuild` false keeps them idle. (Task 6 test.)
5. **Tutorial** — the human can still capture the Trebuchet and hurl a Boulder at the tutorial nation. (Task 6: existing tutorial tests stay green.)

---

### Task 1: Stone Walls type, tier ladder, Hydrogen Bomb off

**Files:**
- Modify: `packages/engine-api/src/game/GameTypes.ts` (enum, `Structures`)
- Modify: `packages/engine-lib/src/game/PackedUnitUpdates.ts`
- Modify: `packages/engine-lib/src/configuration/CapitalTiers.ts` (`requiredCapitalTier`)
- Modify: `packages/engine-lib/src/configuration/Config.ts` (`unitInfo`, `isUnitDisabled`)
- Modify: `packages/engine/src/configuration/EngineConfig.ts` (`unitCost`)
- Modify: `packages/engine/src/game/Game.ts` (params map), `PlayerImpl.ts` (`canSpawnUnitType`)
- Modify: `packages/engine/src/execution/ConstructionExecution.ts` (`isStructure`, `completeConstruction`: `case UnitType.Walls: break;`)
- Modify: `packages/engine/src/execution/PlayerExecution.ts` (Walls on a captured tile are deleted, like Defense Posts)
- Fix every switch `npm run typecheck` flags (client: treat Walls like DefensePost).
- Test: `tests/MedievalWalls.test.ts`; update `tests/CapitalTiers.test.ts` ladder expectations.

**Interfaces:** Produces `UnitType.Walls`; `isUnitDisabled(UnitType.HydrogenBomb) === true` always.

- [ ] Step 1: tests — `requiredCapitalTier(Walls)=2, (Warship)=4, (MIRV)=5, (HydrogenBomb)=0`; `config.isUnitDisabled(HydrogenBomb)` true; a tier-2 player `canBuild(Walls, tile)` is a tile, tier-1 false; Walls cost 25_000 then 50_000; a Walls tile conquered by an enemy deletes the Walls.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: `npx vitest tests/MedievalWalls.test.ts tests/CapitalTiers.test.ts --run` → PASS; `npm run typecheck` clean.
- [ ] Step 5: commit `feat: stone walls type, medieval tier ladder, no hydrogen bomb`.

### Task 2: Walls defense bonus + Boulder

**Files:**
- Modify: `packages/engine/src/execution/AttackExecution.ts` (`defenderHasDefenseNearby` → also report walls; add `defenderHasWalls` to the attack input)
- Modify: `packages/engine/src/configuration/EngineConfig.ts` (`AttackLogicInput.defenderHasWalls`; apply `1.5 *` post bonuses when walls cover the tile, instead of the post's)
- Modify: `packages/engine-lib/src/configuration/CapitalTiers.ts` (`WALLS_RANGE = 15`, `BOULDER_RANGE = 60`)
- Modify: `packages/engine-lib/src/configuration/Config.ts` (`nukeMagnitudes(AtomBomb)` → `{inner:3, outer:6}`, tutorial too)
- Modify: `packages/engine/src/configuration/EngineConfig.ts` (AtomBomb cost 150_000)
- Modify: `packages/engine/src/game/PlayerImpl.ts` (`nukeSpawn`: for AtomBomb only silos within `BOULDER_RANGE` manhattan of the target)
- Modify: `packages/engine/src/execution/NukeExecution.ts` (`detonate`: for AtomBomb count impacted tiles per owner but do **not** `relinquish`, `queueWaterConversion` or `queueNukeImpact`; troop loss and unit destruction unchanged)
- Test: `tests/MedievalBoulder.test.ts`, `tests/MedievalWalls.test.ts`

**Interfaces:** Produces `defenderHasDefenseNearby(mg, tile, defender): { post: boolean; walls: boolean }` (all callers updated), `BOULDER_RANGE`, `WALLS_RANGE`.

- [ ] Step 1: tests — attack logic for a tile 10 tiles from defender Walls has `defenderHasWalls` true, 20 tiles false; attack against walled tile costs more troops than against a post-covered tile; `canBuild(AtomBomb, tile 50 away)` is the silo tile, 70 away false; Boulder detonation: target player's `numTilesOwned()` unchanged, no tile became water, a City within 6 tiles destroyed, troops reduced; Boulder on unowned land and on water doesn't throw.
- [ ] Step 2–4: FAIL → implement → PASS; `npx vitest Nuke Attack SAM --run` green (update expectations that assumed land loss for AtomBomb, keep MIRV-warhead/hydrogen tests only where still reachable).
- [ ] Step 5: commit `feat: boulders from trebuchets and stone walls defense`.

### Task 3: Plague

**Files:**
- Create: `packages/engine/src/execution/PlagueExecution.ts` (+ snapshot type in `ExecutionRegistry.ts`)
- Modify: `packages/engine/src/game/PlayerImpl.ts` (`canSpawnUnitType(MIRV)` → `plagueSpawn(tile)`)
- Modify: `packages/engine/src/execution/ConstructionExecution.ts` (`MIRV` → `new PlagueExecution(player, targetPlayerId)`)
- Test: `tests/MedievalPlague.test.ts`

**Interfaces:**
- `PlagueExecution(launcher: Player, target: Player)`: on init records `perTick = Math.max(1, Math.floor(target.troops() * 0.4 / 300))`; each tick for 300 ticks `target.removeTroops(min(perTick, troops))`; ends early if target dead; displays messages to launcher and target (`events_display.plague_started` / `plague_ended`). `isPlagueOn(target: Player): boolean` (exported) scans `mg.executions()` for an active PlagueExecution on that target.
- `plagueSpawn(tile): TileRef | false` — target owner must be a player, not self/teammate/ally, not already plagued; returns the launcher's capital tile if any, else any owned tile; false if none.

- [ ] Step 1: tests — launching drains ~40% over 300 ticks (±1%); 0 drain to allies (canBuild false); second launch at plagued target → `canBuild(MIRV)` false; target conquered mid-drain → execution inactive, no throw; snapshot mid-drain restores and finishes.
- [ ] Step 2–4: FAIL → implement → PASS; `npx vitest MIRV Nation --run` (update MIRV tests to plague semantics or delete warhead-specific ones; ledger each).
- [ ] Step 5: commit `feat: plague replaces MIRV`.

### Task 4: Archer Tower

**Files:**
- Modify: `packages/engine-lib/src/configuration/Config.ts` (`samRange(level) = min(60, 24 + 6 * level)`; `maxSamRange()` 60)
- Modify: `packages/engine/src/execution/SAMLauncherExecution.ts` (arrows: every 100 ticks, nearest enemy TransportShip/Warship within `samRange(level)` gets a `ShellExecution(tower.tile(), owner, tower, target)`; not while offline/under construction; skip friendly owners)
- Test: `tests/MedievalArcherTower.test.ts`

- [ ] Step 1: tests — `samRange(1)=30`, `samRange(5)=54`; an enemy transport 20 tiles away gets a Shell within 101 ticks; a friendly transport doesn't; Boulder in range is intercepted (existing SAM path).
- [ ] Step 2–5: FAIL → implement → PASS (`npx vitest SAM Capital --run`) → commit `feat: archer towers shoot boulders and boats`.

### Task 5: AI nations

**Files:** `packages/engine/src/execution/nation/NationStructureBehavior.ts` (proactive defense: build Walls instead of a Defense Post when `canBuild(Walls)`), `NationNukeBehavior.ts` (only Boulders; skip candidates where `canBuild(AtomBomb, tile)` is false before scoring), `NationMIRVBehavior.ts` (unchanged logic; relies on `canBuild(MIRV)`).
**Test:** `tests/MedievalNations.test.ts`

- [ ] Step 1: tests — a tier-2 nation that wants a defense post builds Walls; a nation whose only enemies are >60 tiles from its silo launches nothing over 600 ticks; a nation never builds a HydrogenBomb.
- [ ] Step 2–5: FAIL → implement → PASS (`npx vitest Nation Tutorial --run` green) → commit `feat: nations use walls, boulders and plague`.

### Task 6: Art and map rendering

**Files:**
- Modify: `src/client/hud/structureArt.ts` — redraw `"Missile Silo"` as a trebuchet, `"SAM Launcher"` as an archer tower, `"Factory"` as a market (stalls + awnings, accent awnings); add `"Walls"` (stone wall section with gate, accent banner) appended to `STRUCTURE_ART_ORDER`.
- Modify: `src/client/hud/unitArt.ts` — `"Atom Bomb"` → boulder (grey stone, accent ring band), `"MIRV"` → plague icon (green miasma skull), `"Hydrogen Bomb"` → keep (unused).
- Run `npx tsx scripts/genArtAtlases.ts`.
- Modify: `src/client/render/types/UnitType.ts` (`UT_WALLS`, add to `STRUCTURE_TYPES`, append to `ALL_UNIT_TYPES`; `NUKE_MAGNITUDES[UT_ATOM_BOMB] = {inner:3, outer:6}`), `StructurePass.ts`/`StructureLevelPass.ts` (`STRUCTURE_ORDER` + `UT_WALLS`), `structure.frag.glsl` (shape index 7 = hexagon pointy-top for the zoomed-out dot), `render-settings.json` (`Walls` shape `{scale:1, iconFill:1}`; railroad colours brown dirt), `Renderer.ts` (Walls feed the defense-coverage pass with range `WALLS_RANGE`).
- Test: existing `tests/client/StructureArt.test.ts`, `UnitArt.test.ts`, `RenderUnitTypes.test.ts` (update expected orders).

- [ ] Step 1: update the order tests to include Walls → FAIL. Step 2: draw art, regenerate, wire renderer → PASS; `npx vitest tests/client/render tests/client/StructureArt.test.ts tests/client/UnitArt.test.ts --run`.
- [ ] Step 3: preview the sprites (scratch PNG) and fix anything unreadable.
- [ ] Step 4: commit `feat: medieval pixel art and walls on the map`.

### Task 7: HUD, menus and text

**Files:** `src/client/hud/HotbarIcons.ts` (+ `wallsIcon`), `BuildMenu.ts` (remove Hydrogen Bomb item; add Walls item; Factory/Silo/SAM/Atom/MIRV items use new keys), `UnitDisplay.ts` (hotbar: drop Hydrogen Bomb, add Walls with its hotkey slot), `HelpModal.ts` (rows for the new pieces), `resources/lang/en.json`.
**Text (English values, keys unchanged unless new):**
- `unit_type`: missile_silo "Trebuchet", atom_bomb "Boulder", sam_launcher "Archer Tower", mirv "Plague", factory "Market", new `walls` "Stone Walls", railroad "Road".
- `build_menu.desc`: missile_silo "Hurls boulders at nearby land (60 tiles)", atom_bomb "Smashes buildings and troops in a small area", sam_launcher "Shoots down boulders and fires at enemy boats", mirv "Sickens one player: drains their troops over 30s", factory "Builds roads and sends merchant wagons", new `walls` "Strong defense for nearby borders".
- Rewrite every remaining English string that mentions nukes, silos, atom/hydrogen bombs, MIRVs, SAMs, missiles, factories, trains or railroads (grep list in the task), tutorial text included, events (`atom_bomb_detonated` → "{name} - boulder struck", new `plague_started` / `plague_ended`).
**Test:** `tests/client/UnitDisplay.test.ts`, `BuildMenuCapital.test.ts`, `EnJsonSorted.test.ts`, new assertion in `tests/client/MedievalText.test.ts`: no value in `en.json` matches `/\b(nuke|nuclear|atom bomb|hydrogen|MIRV|missile|SAM)\b/i` except keys listed as intentionally untouched (cosmetics/legal).

- [ ] Step 1: MedievalText test → FAIL. Step 2: implement → PASS + client chunks green. Step 3: commit `feat: medieval names, menus and help`.

### Task 8: Verify in game and deploy

- [ ] Full checks: `npm run typecheck`, `npm run lint`, `npx oxfmt --check`, node suite and client suite in chunks (`--maxWorkers=2`).
- [ ] run-openfront: solo game, capitals on, infinite gold/instant build: build Walls, Trebuchet, Archer Tower, Market; hurl a Boulder at a nation (land stays theirs); launch Plague (their troops drop); screenshots.
- [ ] Final whole-branch review (fresh reviewer), fixes, then `npm run build-prod` + `systemctl --user restart openfront.service`, verify live commit.
