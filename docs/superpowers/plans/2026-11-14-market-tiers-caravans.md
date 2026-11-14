# Market from the Start, Hidden Locked Items, Caravans — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three changes. The Market (internal `Factory`) can be built at capital tier 1. Buildings and units the player's capital tier doesn't unlock yet are hidden from every buy menu, instead of shown as locked. Trains are drawn as little horses and travellers.

**Architecture:** One line in the tier ladder. One shared client helper, `isTierLocked(game, type)`, used by the build menu, the hotbar and the radial menu to filter items out. New pixel art for the three train sprites in `unitArt.ts`, with the atlas regenerated. Names in `en.json` change from wagons to traders.

**Tech Stack:** TypeScript, Lit, Vitest.

**Spec:** the user's request, 2026-11-14: "making the market available from beginning; if you are not the level yet you don't show they are available to buy; instead of trains for the market do little horses and travelers". The context is the medieval theme spec, `docs/superpowers/specs/2026-11-13-medieval-theme-design.md`.

## Global Constraints

- Tier ladder after this change:
  - Tier 1: City, Defense Post, **Market (`Factory`)**
  - Tier 2: Port, Stone Walls
  - Tier 3: Archer Tower, Trebuchet, Boulder
  - Tier 4: Warship
  - Tier 5: Plague
- "Hidden" means the item doesn't appear at all in the build menu, the hotbar or the radial build/attack menus. It is not shown greyed out.
- Nothing is hidden by tier when capitals are off, or for bots. `Config.requiredTierFor` already returns 0 then.
- Internal names stay the same: `Train`, `TrainEngine`, `TrainCarriage`, `TrainCarriageLoaded`.
- Text is English only, in `resources/lang/en.json`, with keys kept sorted.

## Review Focus

1. **Tier rises mid-game.** Upgrading the capital from tier 1 to 2 must make Port and Walls appear without a page reload. The hotbar re-renders every tick; the menus are recomputed on open. (Task 2 test: change the tier and re-check.)
2. **The capital is lost and the tier drops.** Items above the new tier disappear. A hotkey for a hidden item does nothing. The engine already refuses the build, so the client must not throw. (Task 2 test.)
3. **Capitals off.** Every item shows exactly as before. (Task 2 test.)
4. **Tutorial.** The hotbar's tutorial mode shows only the Boulder. That path must stay intact (existing UnitDisplay tutorial tests).

---

### Task 1: Market at tier 1

**Files:** `packages/engine-lib/src/configuration/CapitalTiers.ts` (`requiredCapitalTier`), `tests/CapitalTiers.test.ts`.

- [ ] Step 1: change the ladder test to `expect(requiredCapitalTier(UnitType.Factory)).toBe(1)` → `npx vitest tests/CapitalTiers.test.ts --run` → FAIL.
- [ ] Step 2: move `UnitType.Factory` to the tier-1 case.
- [ ] Step 3: run `npx vitest tests/CapitalTiers.test.ts tests/CapitalGate.test.ts tests/Nation --run` → PASS, updating any nation or economy expectations that relied on the Market being tier 2.
- [ ] Step 4: commit `feat: market from tier 1`.

### Task 2: Hide items above the player's tier

**Files:**
- Create: `src/client/hud/TierLock.ts`
- Modify:
  - `src/client/hud/layers/BuildMenu.ts`: in `getBuildableUnits`, filter out tier-locked items. Remove the `lockedTier` method and its "requires tier" label and tooltip, which are now unreachable.
  - `src/client/hud/layers/UnitDisplay.ts`: `isUnitDisplayed` also hides tier-locked types.
  - `src/client/hud/layers/RadialMenuElements.ts`: `getAllEnabledUnits` takes the game and drops tier-locked types.
  - `resources/lang/en.json`: delete `build_menu.requires_tier`.
- Tests:
  - New: `tests/client/TierLock.test.ts`.
  - Update: `tests/client/BuildMenuCapital.test.ts`. It currently asserts `lockedTier`; replace those cases with the new filtering.

**Interfaces:** produces `isTierLocked(game: { myPlayer(): PlayerLike | null; config(): { requiredTierFor(type: UnitType, p: PlayerLike): number } }, type: UnitType): boolean`. It returns `requiredTierFor(type, me) > capitalTier(me)`, and false when there is no player.

- [ ] Step 1: write the tests.
  - `isTierLocked` is true for Port at tier 1, false at tier 2, false for City at tier 1, and false everywhere when `requiredTierFor` returns 0.
  - BuildMenu `getBuildableUnits()` has no Port at tier 1 but has Market and City. After raising the tier to 2, Port is there.
  - The hotbar at tier 1 renders no Port or Walls button; at tier 2 it does.
  - The radial menu `getAllEnabledUnits` at tier 1 has no Port or Trebuchet.
- [ ] Step 2: run `npx vitest run tests/client/TierLock.test.ts tests/client/BuildMenuCapital.test.ts` → FAIL.
- [ ] Step 3: implement the helper and wire it into the three menus.
- [ ] Step 4: run `npx vitest run tests/client/TierLock.test.ts tests/client/BuildMenuCapital.test.ts tests/client/UnitDisplay.test.ts tests/client/UnitDisplayCapital.test.ts tests/radialMenuElements.test.ts tests/client/MainRadialMenu.test.ts tests/client/graphics` → PASS. Also run `tests/client/MedievalText.test.ts` and `tests/EnJsonSorted.test.ts`.
- [ ] Step 5: commit `feat: hide items above the capital tier`.

### Task 3: Horses and travellers instead of trains

**Files:**
- Modify: `src/client/hud/unitArt.ts`. Redraw the three train sprites at the same small size (about 14×12 px inside the 32 grid), with owner accents:
  - `TrainEngine`: a horse with a rider; the accent is the saddle cloth.
  - `TrainCarriage`: a traveller on foot with a staff and pack; the accent is the cloak.
  - `TrainCarriageLoaded`: a pack horse carrying sacks; the accent is the blanket.
- Run `npx tsx scripts/genArtAtlases.ts`.
- Modify `resources/lang/en.json`: wagon wording becomes traders.
  - `effects.type.train` → "Caravan"
  - `game_info_modal.train_trade` → "Caravan"
  - `player_stats_table.trains` → "Caravans"
  - `trains_external` → "Others' Caravans"
  - `leaderboard.trainTradeGoldPerMin` → "Caravan Trade Gold/min"
  - `player_stats_tree.stats_*train_gold*` → "Caravan Gold" / "Others' Caravan Gold"
  - `graphics_setting.cosmetics_trains_*` → "Caravans" / "Custom caravan colors"
  - `chat.misc.build_closer` → "Build closer to get caravans!"
  - Market descriptions in `build_menu.desc.factory`, `help_modal.build_factory_desc` and `tutorial.step.factory_info`: "merchant wagons" → "traders on horseback and on foot".
  - Add `/\bwagons?\b/i` to the `MedievalText` check, so no wagon text is left over.
- Tests: `tests/client/UnitArt.test.ts` (32×32 grids, accent present, atlas matches the art) and `tests/client/MedievalText.test.ts`.

- [ ] Step 1: add `wagons?` to the MedievalText pattern → FAIL.
- [ ] Step 2: draw the sprites with the scratch generator, preview them as a PNG, check they're readable, and paste them into `unitArt.ts`. Regenerate the atlas and update the text.
- [ ] Step 3: run `npx vitest run tests/client/UnitArt.test.ts tests/client/MedievalText.test.ts tests/EnJsonSorted.test.ts tests/client/render` → PASS.
- [ ] Step 4: check in the game with run-openfront (solo game, a Market and two Cities, Capitals on). At tier 1 the hotbar shows the Market and no Port. Zoomed in on a road, horses and travellers move along it.
- [ ] Step 5: commit `feat: caravans of horses and travellers`.
