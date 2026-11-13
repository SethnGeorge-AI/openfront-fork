import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { unitAtlasPng } from "../../scripts/genArtAtlases";
import { PIXEL_PALETTE } from "../../src/client/hud/pixelArt";
import {
  UNIT_ART,
  UNIT_ART_ORDER,
  unitIconUrl,
} from "../../src/client/hud/unitArt";
import { UNIT_ORDER } from "../../src/client/render/gl/passes/UnitPass";

describe("unit pixel art", () => {
  it("covers every unit sprite, in the unit atlas's column order", () => {
    expect(UNIT_ART_ORDER).toEqual(UNIT_ORDER);
    expect(Object.keys(UNIT_ART).sort()).toEqual([...UNIT_ART_ORDER].sort());
  });

  it.each(Object.entries(UNIT_ART))(
    "%s is a 32x32 grid of palette colours with an owner accent",
    (_name, rows) => {
      expect(rows).toHaveLength(32);
      for (const row of rows) {
        expect(row).toHaveLength(32);
        for (const ch of row) {
          expect(
            ch === "." || ch === "F" || ch === "f" || ch in PIXEL_PALETTE,
          ).toBe(true);
        }
      }
      // The accent carries the owner's colour and the combat signals.
      expect(rows.join("")).toMatch(/[Ff]/);
    },
  );

  it("gives the buildable units an inline SVG icon", () => {
    for (const type of [
      "Warship",
      "Atom Bomb",
      "Hydrogen Bomb",
      "MIRV",
      "Transport",
    ] as const) {
      expect(unitIconUrl(type)).toMatch(/^data:image\/svg\+xml,/);
    }
  });

  it("the committed unit atlas matches the art (run scripts/genArtAtlases.ts)", () => {
    const committed = fs.readFileSync(
      path.join(__dirname, "../../resources/atlases/unit-atlas.png"),
    );
    expect(committed.equals(unitAtlasPng())).toBe(true);
  });
});
