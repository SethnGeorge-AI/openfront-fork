// Writes the map's pixel-art atlases from the art in src/client/hud:
//   resources/atlases/icon-atlas.png  buildings (structureArt.ts), 64px cells
//   resources/atlases/unit-atlas.png  units (unitArt.ts), 32px cells
// Run with `npx tsx scripts/genArtAtlases.ts` after changing the art.
//
// Layout: one cell-wide column per sprite (32px art scaled to the cell,
// nearest), in the art's order. Top half: the art, owner accents stored as
// grey (the shader multiplies in the owner's colour). Bottom half: the accent
// mask, white where the owner's colour goes.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import zlib from "zlib";
import { OUTLINE_OPACITY, PIXEL_PALETTE } from "../src/client/hud/pixelArt";
import {
  STRUCTURE_ART,
  STRUCTURE_ART_ORDER,
} from "../src/client/hud/structureArt";
import { UNIT_ART, UNIT_ART_ORDER } from "../src/client/hud/unitArt";

/** Owner accents as grey: the shader multiplies the owner's colour by this. */
const ACCENT_GREY: Record<string, number> = { F: 255, f: 175 };

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}

function atlasPixels(
  sprites: readonly (readonly string[])[],
  cell: number,
): { width: number; height: number; data: Buffer } {
  const scale = cell / 32;
  const width = cell * sprites.length;
  const height = cell * 2;
  const data = Buffer.alloc(width * height * 4);
  const set = (x: number, y: number, c: number[]) =>
    data.set(c, (y * width + x) * 4);
  sprites.forEach((rows, col) => {
    rows.forEach((row, py) => {
      for (let px = 0; px < row.length; px++) {
        const ch = row[px];
        if (ch === ".") continue;
        const grey = ACCENT_GREY[ch];
        const art =
          grey !== undefined
            ? [grey, grey, grey, 255]
            : [
                ...rgb(PIXEL_PALETTE[ch]),
                ch === "k" ? Math.round(OUTLINE_OPACITY * 255) : 255,
              ];
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const x = col * cell + px * scale + dx;
            const y = py * scale + dy;
            set(x, y, art);
            if (grey !== undefined) set(x, y + cell, [255, 255, 255, 255]);
          }
        }
      }
    });
  });
  return { width, height, data };
}

function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

/** PNG bytes, deterministic so a test can compare the committed file. */
function encodePng(width: number, height: number, data: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA, no interlace
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    rows.push(
      Buffer.from([0]),
      data.subarray(y * width * 4, (y + 1) * width * 4),
    );
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function atlasPng(sprites: readonly (readonly string[])[], cell: number) {
  const { width, height, data } = atlasPixels(sprites, cell);
  return encodePng(width, height, data);
}

export function structureAtlasPng(): Buffer {
  return atlasPng(
    STRUCTURE_ART_ORDER.map((t) => STRUCTURE_ART[t]),
    64,
  );
}

export function unitAtlasPng(): Buffer {
  return atlasPng(
    UNIT_ART_ORDER.map((t) => UNIT_ART[t]),
    32,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "../resources/atlases",
  );
  fs.writeFileSync(path.join(dir, "icon-atlas.png"), structureAtlasPng());
  fs.writeFileSync(path.join(dir, "unit-atlas.png"), unitAtlasPng());
  console.log(`wrote icon-atlas.png and unit-atlas.png in ${dir}`);
}
