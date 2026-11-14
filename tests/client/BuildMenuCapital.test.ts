import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { BuildMenu } from "../../src/client/hud/layers/BuildMenu";
import { gameAtTier } from "../util/TierLockFake";

function types(menu: BuildMenu): UnitType[] {
  return (menu as any)
    .getBuildableUnits()
    .flat()
    .map((i: any) => i.unitType);
}

describe("BuildMenu capital tiers", () => {
  test("hides tier-locked items and shows them once unlocked", () => {
    const menu = new BuildMenu();
    menu.game = gameAtTier(1);
    expect(types(menu)).not.toContain(UnitType.Port);
    expect(types(menu)).toContain(UnitType.City);
    expect(types(menu)).toContain(UnitType.Factory);
    menu.game = gameAtTier(2);
    expect(types(menu)).toContain(UnitType.Port);
  });

  test("hides nothing with capitals off", () => {
    const menu = new BuildMenu();
    menu.game = gameAtTier(0, false);
    expect(types(menu)).toContain(UnitType.MIRV);
  });
});
