# Supply and Encirclement — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land not connected to a capital, City or Fort is "cut off": it is cheaper and faster to conquer, it drains its owner's troops, and it shows a hatch on the map. Land near a supply source defends a little better. A new Fort building acts as a supply source.

**Architecture:**
- **Engine:** the cut-off state is bit 15 of the per-tile state word in `GameMapImpl`. Today that bit is reserved.
  - It reaches the client through the existing packed tile updates, and the territory shader can read it directly.
  - It is snapshotted like the defense-bonus bit.
- **Computing it:** each player's existing cluster pass in `PlayerExecution` writes the bit for that player's tiles after annexation. A per-player dirty flag makes the pass rerun when a supply source appears, disappears or changes tier.
- **Combat:** `attackLogic` gets two new input flags.
- **Drain:** runs in `PlayerExecution`.

**Tech Stack:** TypeScript, Vitest, WebGL2 GLSL, Lit.

**Spec:** `docs/superpowers/specs/2026-11-14-supply-encirclement-design.md`

**Deviation from spec (ruling):**
- **What changes:** the spec's "settled" section says to keep the state in a separate game-level `Uint8Array` that isn't snapshotted. This plan stores it in tile-state bit 15 instead.
- **Why:**
  - It reaches the client for free, through the tile updates and the shader's state texture.
  - It is snapshotted for free, as a list like `defense`.
  - It is cleared on conquest in the same place as fallout.
- **What stays the same:** O(1) lookups, the same connectivity, and no per-tick map pass.
- **Cost if wrong:** bit 15 is no longer available for something else later.

## Global Constraints

- Supply sources: the player's `Capital`, `City` and `Fort` units. Each must be active, not `isUnderConstruction()`, and not `config.isStructureOffline(unit)`. Bots are never offline.
- **Cut-off tile:**
  - attacker troop loss ×**0.5**
  - tile cost ×**0.5**
- **Near-supply tile:** an owner's source is within **20** tiles (`hasUnitNearby`).
  - defence `mag` ×**1.15**
  - tile cost ×**1.15**
  - A cut-off tile is never near-supply.
- **Drain:** every **10** ticks the owner loses `floor(troops × 0.015 × cutOffTiles / numTilesOwned)`.
- **Fully enclosed pockets:** today's instant annex stays unchanged.
- **No-source fallback:** only when the player has **zero** active sources is the largest cluster treated as supplied.
- **Connectivity:** use exactly the clusters `calculateClusters` produces. Write no second definition.
- **Fort:**
  - `UnitType.Fort = "Fort"`, appended to the enum, `PACKED_UNIT_TYPES` (index 20) and the client `ALL_UNIT_TYPES` / `STRUCTURE_TYPES`.
  - Capital tier **2**.
  - Cost `min(125_000, (n+1)×25_000)`.
  - Passive structure built on the player's own land.
- **Engine rules:** deterministic. Use no `Math.random`, `Date` or approximated `Math`. Engine changes need tests that run real games (`tests/util/Setup.ts`).
- **Text:**
  - Edit only `resources/lang/en.json`, with keys sorted.
  - Use medieval wording, so the `MedievalText` test keeps passing.
  - Fort description: "Supplies nearby land. Land cut off from a capital, City or Fort is easier to take and drains troops."
- **Unit types:** never renumber or rename existing types.
- **Test runs:** never run the full vitest suite in one go (it runs out of memory). Run the named files, or chunks with `--maxWorkers=2`.

## Review Focus

1. **A Fort finishing inside a cut-off pocket, with no tile changing.** The pocket must become supplied at the next pass, which needs the dirty flag. Test: Task 3, `fort completion rescues a pocket`.
2. **Snapshot and restore mid-game with cut-off land.** The restored game must match the original exactly. Test: Task 2 round-trip, plus the existing full-game snapshot test in Task 3.
3. **A tile conquered while cut off.** The new owner must not inherit the cut-off bit. Test: Task 2, `conquest clears the cut-off bit`.
4. **Capitals off and no Cities.** A player whose only land is one cluster must never be drained. Test: Task 3, `no sources: largest cluster supplied`.
5. **Losing capital tiers takes a Fort offline.** The Fort stops supplying. Test: Task 3, `offline fort does not supply`.

---

### Task 1: Fort unit type (engine)

**Files:**
- Modify:
  - `packages/engine-api/src/game/GameTypes.ts`: the enum, and the structure list at about line 245
  - `packages/engine-lib/src/game/PackedUnitUpdates.ts`
  - `packages/engine-lib/src/configuration/CapitalTiers.ts`: `requiredCapitalTier`, case tier 2
  - `packages/engine-lib/src/configuration/Config.ts`: wherever `Hospital` is listed as a structure
  - `packages/engine/src/configuration/EngineConfig.ts`: the cost, next to Walls
  - `packages/engine/src/execution/ConstructionExecution.ts`
  - `packages/engine/src/game/PlayerImpl.ts`: `canSpawnUnitType`
- Test: `tests/SupplyFort.test.ts`

**Interfaces:** produces `UnitType.Fort`, which later tasks use.

- [ ] Step 1: write the tests.
  - `requiredCapitalTier(UnitType.Fort) === 2`.
  - Cost for a player who owns 0 Forts is 25_000; with 9 Forts it is 125_000.
  - On `plains` with `instantBuild`, `player.canBuild(UnitType.Fort, ownTile)` is truthy. `buildUnit` creates a unit whose `type()` is `Fort`.
- [ ] Step 2: run `npx vitest tests/SupplyFort.test.ts --run`. Expected: FAIL.
- [ ] Step 3: add Fort everywhere Hospital appears as a passive structure. Follow commit `7bd2ab5` (the hospital commit) as the template.
- [ ] Step 4: run `npx vitest tests/SupplyFort.test.ts tests/CapitalTiers.test.ts tests/MedievalHospital.test.ts tests/FullGameSnapshot.test.ts --run`. Expected: PASS.
- [ ] Step 5: commit `feat: fort unit type`.

### Task 2: Cut-off tile bit

**Files:**
- Modify:
  - `packages/engine-lib/src/game/GameMapImpl.ts`:
    - `CUT_OFF_BIT = 15`
    - `isCutOff(ref)` / `setCutOff(ref, v)`
    - a `cutOff: zTiles()` list in `snapshot()`, the restore path and the schema. Make it optional so old snapshots still load.
  - the `GameMap` interface in `packages/engine-api/src/game/GameMap.ts`
  - `packages/engine/src/game/Game.ts`
  - `packages/engine/src/game/GameImpl.ts`:
    - `isCutOff(tile)`
    - `setCutOff(tile, value)`, which records a tile update only when the bit changes
    - `conquer` and `relinquish` clear the bit, next to `setFallout(tile,false)`
  - `src/client/render/gl/utils/TileCodec.ts`: `CUT_OFF_BIT = 1 << 15` and `TILE_DEFINES.CUT_OFF_BIT: 15`
- Test: `tests/SupplyCutOffBit.test.ts`

**Interfaces:** produces `Game.isCutOff(tile: TileRef): boolean` and `Game.setCutOff(tile: TileRef, value: boolean): void`.

- [ ] Step 1: write the tests.
  - `setCutOff(t,true)`, then `isCutOff(t)` is true, and the owner (`ownerID`) is unchanged.
  - A packed tile update was recorded on the change, and none on a repeated `setCutOff(t,true)`.
  - **`conquest clears the cut-off bit`:** another player conquers `t`, and `isCutOff(t)` is false.
  - **Snapshot round trip:** `snapshotGame`, then `restoreGame`, and `isCutOff(t)` is still true.
- [ ] Step 2: run `npx vitest tests/SupplyCutOffBit.test.ts --run`. Expected: FAIL.
- [ ] Step 3: implement it.
- [ ] Step 4: run `npx vitest tests/SupplyCutOffBit.test.ts tests/FullGameSnapshot.test.ts tests/client/render --run`. Expected: PASS.
- [ ] Step 5: commit `feat: cut-off tile bit`.

### Task 3: Supply pass, dirty flag, drain

**Files:**
- Modify:
  - `packages/engine/src/execution/PlayerExecution.ts`
  - `packages/engine/src/game/PlayerImpl.ts` and `Game.ts`
  - `packages/engine/src/game/UnitImpl.ts`
- Create: `packages/engine-lib/src/configuration/Supply.ts`, holding the constants and `isSupplySource`.
- Test: `tests/Supply.test.ts`

**Interfaces:**
- Consumes `UnitType.Fort` (Task 1) and `Game.setCutOff` / `isCutOff` (Task 2).
- Produces:
  - `SUPPLY_TYPES = [Capital, City, Fort]`
  - `SUPPLY_NEAR_RANGE = 20`
  - `CUT_OFF_LOSS_MULT = 0.5`, `CUT_OFF_COST_MULT = 0.5`
  - `NEAR_SUPPLY_MULT = 1.15`
  - `SUPPLY_DRAIN_RATE = 0.015`, `SUPPLY_DRAIN_INTERVAL = 10`
  - `isSupplySource(unit: UnitLike, config): boolean`
  - `Player.cutOffTiles(): number`
  - `Player.markSupplyDirty(): void`

How the pass works:
- After `removeClusters`' three passes, run `updateSupply(clusters, clusterRemoved)`. Clusters the pinch pass changed are fine: their tiles changed owner, so the next pass fixes them.
- Put the tiles of the player's sources in a `Set`. A cluster is supplied if any of its tiles is in the set.
- With zero sources, only the largest cluster (`largestIndex`) is supplied.
- Call `setCutOff` on every tile of every remaining cluster, then store the cut-off count on the player.
- The pass condition becomes `(lastTileChange >= lastCalc) || player.supplyDirty`. Clear the flag when the pass runs.
- `UnitImpl` calls `owner.markSupplyDirty()` when a `SUPPLY_TYPES` unit:
  - is created
  - finishes construction
  - is deleted
  - changes owner (for both owners)
  - changes level

  Because a level change flips `isStructureOffline` for other buildings, also mark dirty on every **Capital** level change.
- **Drain:** in `PlayerExecution.tick`, when `ticks % SUPPLY_DRAIN_INTERVAL === 0` and `cutOffTiles > 0`, call `removeTroops(floor(troops × rate × cutOff / numTilesOwned))`.

- [ ] Step 1: write the tests on `plains`. Give a player two clusters joined by a 1-tile corridor, with a City in cluster A. Then cut the corridor by having an enemy conquer it.
  - **`cut corridor marks the far cluster`:** after 25 ticks, every tile of B `isCutOff` and none of A does. `cutOffTiles()` equals B's size.
  - **`drain`:** with B a third of the land and troops = 100_000, troops after one drain tick (growth subtracted, as in the `MedievalHospital` test) are lower by `floor(100_000 × 0.015 / 3) = 500` ± 1.
  - **`fort completion rescues a pocket`:** build a Fort in B with `instantBuild`, change no tiles, and after 25 ticks no tile of B is cut off.
  - **`no sources: largest cluster supplied`:** with capitals off and no City, one cluster gives `cutOffTiles() === 0` and no drain.
  - **`offline fort does not supply`:** with capitals on, the capital at tier 1 makes the Fort offline (tier 2). Its pocket stays cut off.
  - **`reconnect clears`:** reconquer the corridor, and after 25 ticks B is not cut off.
  - **`instant annex unchanged`:** a cluster fully surrounded by one enemy is still annexed, as before.
- [ ] Step 2: run `npx vitest tests/Supply.test.ts --run`. Expected: FAIL.
- [ ] Step 3: implement it.
- [ ] Step 4: run `npx vitest tests/Supply.test.ts tests/PlayerExecution tests/FullGameSnapshot.test.ts tests/Capital --run --maxWorkers=2`. Expected: PASS.
- [ ] Step 5: commit `feat: supply pass, cut-off drain`.

### Task 4: Combat modifiers

**Files:**
- Modify:
  - `packages/engine/src/configuration/EngineConfig.ts`: `AttackLogicInput` gets `defenderCutOff?: boolean` and `defenderNearSupply?: boolean`. Apply them in `attackLogic`, after Walls/Post, for owned defenders only.
  - `packages/engine/src/execution/AttackExecution.ts`: in `attackLogicInput`, set `defenderCutOff = mg.isCutOff(tile)`. Set `defenderNearSupply = !cutOff && SUPPLY_TYPES.some(t => mg.hasUnitNearby(tile, SUPPLY_NEAR_RANGE, t, defender.id()))`.
- Test: `tests/SupplyCombat.test.ts`

- [ ] Step 1: write the tests.
  - **Direct `attackLogic`:** take a baseline input. With `defenderCutOff: true`, `attackerTroopLoss` and `tickFraction` are each ×0.5 of the baseline (`toBeCloseTo`). With `defenderNearSupply: true`, both are ×1.15.
  - Terra nullius (`defender: null`) is unchanged by either flag.
  - **Integration:** the same attack, with the same troops, into the same tiles, takes cut-off tiles faster (more tiles after 20 ticks) than when they're supplied.
  - **`cut-off wins`:** a cut-off tile within 20 tiles of a City in another cluster gets `defenderNearSupply === false`. Expose `attackLogicInput` to the test, or assert through the loss numbers.
- [ ] Step 2: run `npx vitest tests/SupplyCombat.test.ts --run`. Expected: FAIL.
- [ ] Step 3: implement it.
- [ ] Step 4: run `npx vitest tests/SupplyCombat.test.ts tests/Attack --run --maxWorkers=2`. Expected: PASS. If existing attack-balance tests shift because of the near-supply bonus, look first at what the test checks. Update expectations only where the bonus explains the change, and ledger each one.
- [ ] Step 5: commit `feat: supply affects combat`.

### Task 5: Fort in the client (art, menus, text)

**Files:**
- Modify:
  - `src/client/hud/structureArt.ts`: a `Fort` 32×32 grid (a wooden palisade stockade with gate and corner posts, the owner `F`/`f` accent on a flag), appended to `STRUCTURE_ART_ORDER`
  - `scripts/genArtAtlases.ts`, if its column list isn't derived from that order. Regenerate with `npx tsx scripts/genArtAtlases.ts`, which gives `icon-atlas.png` 10 columns.
  - `src/client/render/types/UnitType.ts` (`UT_FORT`, `STRUCTURE_TYPES`, `ALL_UNIT_TYPES`)
  - `StructurePass` / `StructureLevelPass` `STRUCTURE_ORDER`
  - the `structure.frag.glsl` shape index 9 (reuse the Walls shape)
  - `render-settings.json`
  - `src/client/hud/HotbarIcons.ts` (`fortIcon`)
  - `src/client/hud/layers/BuildMenu.ts` (a build table entry after Walls)
  - `resources/lang/en.json` (`unit_type.fort`: "Fort", `build_menu.desc.fort`: the text in Global Constraints, help modal entry if Walls has one)
- Test: extend `tests/client/StructureArt.test.ts` (covers Fort, atlas byte match) and `tests/client/MedievalMenus.test.ts` (Fort in the build menu at tier 2, hidden at tier 1 through `isTierLocked`).

- [ ] Step 1: write the test additions. Run `npx vitest tests/client/StructureArt.test.ts tests/client/MedievalMenus.test.ts --run`. Expected: FAIL.
- [ ] Step 2: draw the sprite with the scratch preview, check it reads at 30px, then paste it in and regenerate the atlas.
- [ ] Step 3: wire the menus and text.
- [ ] Step 4: run `npx vitest tests/client/StructureArt.test.ts tests/client/MedievalMenus.test.ts tests/client/MedievalText.test.ts tests/EnJsonSorted.test.ts tests/client/TierLock.test.ts tests/client/render --run --maxWorkers=2`. Expected: PASS.
- [ ] Step 5: commit `feat: fort art and build menu`.

### Task 6: Hatch over cut-off land

**Files:**
- Modify:
  - `src/client/render/gl/shaders/territory/territory.frag.glsl`: when `(state & (1u << CUT_OFF_BIT)) != 0u` and the tile is owned, darken alternate diagonal stripes, `mod(floor(worldX + worldY), 4.0) < 1.0`. Use about 35% black, in world-tile space so it scales with zoom.
  - `TerritoryPass.ts`, only if the defines list needs the new define.
- Test: `tests/client/SupplyHatch.test.ts` asserts that `TILE_DEFINES.CUT_OFF_BIT === 15` and that the territory shader source references `CUT_OFF_BIT`.

- [ ] Step 1: write the test. Run it. Expected: FAIL.
- [ ] Step 2: implement it.
- [ ] Step 3: run `npx vitest tests/client/SupplyHatch.test.ts tests/client/render tests/client/PlagueTint.test.ts --run --maxWorkers=2`. Expected: PASS.
- [ ] Step 4: commit `feat: hatch cut-off land`.

### Task 7: AI nations use supply

**Files:**
- Modify:
  - `packages/engine/src/execution/nation/NationStructureBehavior.ts`: build a Fort when the nation has cut-off tiles or a cluster more than 40 tiles from any source. Cap Forts at about 1 per 150 tiles. Count them like Walls.
  - `packages/engine/src/execution/nation/NationAttackBehavior.ts`: add a bonus when scoring an enemy target, proportional to that enemy's `cutOffTiles() / numTilesOwned()`.
- Test: `tests/SupplyNations.test.ts`
  - A nation with a cut-off pocket and enough gold builds a Fort within N ticks.
  - The target scoring ranks an enemy with 30% cut-off above an otherwise identical enemy with none.

- [ ] Step 1: write the tests. Run them. Expected: FAIL.
- [ ] Step 2: implement it.
- [ ] Step 3: run `npx vitest tests/SupplyNations.test.ts tests/Nation --run --maxWorkers=2`. Expected: PASS. Update the NationStructureBehavior fakes if they list unit types.
- [ ] Step 4: commit `feat: nations use supply`.

### Task 8: Check in the game

- [ ] Step 1: use the run-openfront skill: a solo game on Greenland with capitals on, instant build and infinite gold.
  - Expand, build a Fort, then let an AI cut a corridor (or `conquer` through page JS for the test).
  - Screenshot the hatch on the cut-off land and the Fort sprite on the map and in the build menu.
  - Confirm the hatch clears after a Fort is built there.
- [ ] Step 2: run `npm run typecheck`, `npm run lint` and `npx oxfmt --check`. Then run the full suite in chunks: `tests/client` with `--maxWorkers=2`, then the remaining folders with `--maxWorkers=2`.
  - Expected: all pass except the `tests/server/RenderHtml.test.ts` failure that was already there.
- [ ] Step 3: commit any formatting fixes with `chore: format`.
