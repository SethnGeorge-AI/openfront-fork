import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { flattenedBuildTable } from "../../src/client/hud/layers/BuildMenu";

describe("medieval build menu", () => {
  test("offers Stone Walls and no hydrogen bomb", () => {
    const types = flattenedBuildTable.map((i) => i.unitType);
    expect(types).toContain(UnitType.Walls);
    expect(types).not.toContain(UnitType.HydrogenBomb);
  });
});
