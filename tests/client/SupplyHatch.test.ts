import { readFileSync } from "fs";
import { TILE_DEFINES } from "../../src/client/render/gl/utils/TileCodec";

describe("cut-off hatch", () => {
  test("territory shader hatches tiles with the cut-off bit", () => {
    expect(TILE_DEFINES.CUT_OFF_BIT).toBe(15);
    const src = readFileSync(
      "src/client/render/gl/shaders/map-overlay/territory.frag.glsl",
      "utf8",
    );
    expect(src).toContain("CUT_OFF_BIT");
  });
});
