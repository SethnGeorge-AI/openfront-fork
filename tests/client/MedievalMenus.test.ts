import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { flattenedBuildTable } from "../../src/client/hud/layers/BuildMenu";
import { isTierLocked } from "../../src/client/hud/TierLock";
import { gameAtTier } from "../util/TierLockFake";

describe("medieval build menu", () => {
  test("offers Stone Walls and no hydrogen bomb", () => {
    const types = flattenedBuildTable.map((i) => i.unitType);
    expect(types).toContain(UnitType.Walls);
    expect(types).not.toContain(UnitType.HydrogenBomb);
  });

  test("offers a Fort after Walls, locked at tier 1 and open at tier 2", () => {
    const types = flattenedBuildTable.map((i) => i.unitType);
    expect(types.indexOf(UnitType.Fort)).toBe(
      types.indexOf(UnitType.Walls) + 1,
    );
    expect(isTierLocked(gameAtTier(1), UnitType.Fort)).toBe(true);
    expect(isTierLocked(gameAtTier(2), UnitType.Fort)).toBe(false);
  });
});
