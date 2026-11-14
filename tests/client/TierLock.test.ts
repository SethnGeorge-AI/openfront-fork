import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { getAllEnabledUnits } from "../../src/client/hud/layers/RadialMenuElements";
import { isTierLocked } from "../../src/client/hud/TierLock";
import { gameAtTier } from "../util/TierLockFake";

describe("isTierLocked", () => {
  test("locks Port at tier 1 only", () => {
    expect(isTierLocked(gameAtTier(1), UnitType.Port)).toBe(true);
    expect(isTierLocked(gameAtTier(2), UnitType.Port)).toBe(false);
    expect(isTierLocked(gameAtTier(1), UnitType.City)).toBe(false);
  });

  test("never locks with capitals off or without a player", () => {
    expect(isTierLocked(gameAtTier(1, false), UnitType.MIRV)).toBe(false);
    const g = { ...gameAtTier(1), myPlayer: () => null };
    expect(isTierLocked(g, UnitType.MIRV)).toBe(false);
  });
});

describe("radial menu getAllEnabledUnits", () => {
  test("drops tier-locked structures and attacks", () => {
    const g = gameAtTier(1);
    const structures = getAllEnabledUnits(true, g);
    expect(structures.has(UnitType.Port)).toBe(false);
    expect(structures.has(UnitType.City)).toBe(true);
    expect(getAllEnabledUnits(true, gameAtTier(2)).has(UnitType.Port)).toBe(
      true,
    );
    expect(getAllEnabledUnits(false, g).has(UnitType.AtomBomb)).toBe(false);
  });
});
