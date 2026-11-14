import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { requiresMissileSilo } from "../../src/client/controllers/BuildPreviewController";
import { highlightTypesForUnit } from "../../src/client/InputHandler";

describe("Plague in the build UI", () => {
  test("needs no trebuchet to place", () => {
    expect(requiresMissileSilo(UnitType.MIRV)).toBe(false);
    expect(requiresMissileSilo(UnitType.AtomBomb)).toBe(true);
  });

  test("highlights the capital it is sent from", () => {
    expect(highlightTypesForUnit(UnitType.MIRV)).toEqual([UnitType.Capital]);
  });
});
