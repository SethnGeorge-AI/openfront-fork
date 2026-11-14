import { PlayerType, UnitType } from "@openfront/engine-api/game/GameTypes";
import { getAllEnabledUnits } from "../../src/client/hud/layers/RadialMenuElements";
import { isTierLocked } from "../../src/client/hud/TierLock";

export function gameAtTier(tier: number, capitals = true) {
  const player = {
    type: () => PlayerType.Human,
    units: (t: UnitType) =>
      t === UnitType.Capital && tier > 0 ? [{ level: () => tier }] : [],
  };
  const tiers: Partial<Record<UnitType, number>> = {
    [UnitType.City]: 1,
    [UnitType.Factory]: 1,
    [UnitType.Port]: 2,
    [UnitType.Walls]: 2,
    [UnitType.AtomBomb]: 3,
    [UnitType.MIRV]: 5,
  };
  return {
    myPlayer: () => player,
    config: () => ({
      isUnitDisabled: () => false,
      requiredTierFor: (type: UnitType) => (capitals ? (tiers[type] ?? 0) : 0),
    }),
  } as any;
}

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
