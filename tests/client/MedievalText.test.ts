import fs from "fs";
import path from "path";
import { expect, test } from "vitest";

// Strings that keep modern words on purpose: map names and descriptions are
// real-world flavour, the hydrogen bomb is disabled, and "water nukes" is a
// lobby option that no longer has any effect.
const ALLOWED = [
  /^map\./,
  /^map_description\./,
  /^effects\.nukeType\.hydro$/,
  /^unit_type\.hydrogen_bomb$/,
  /^game_settings\.water_nukes$/,
  /^public_game_modifier\.water_nukes$/,
];

const MODERN =
  /\b(nukes?|nuked|nuking|nuclear|atom bombs?|hydrogen|MIRVs?|missiles?|SAMs?|silos?|factor(y|ies)|trains?|wagons?|railroads?|warheads?)\b/i;

test("player-facing English text is medieval", () => {
  const en = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "../../resources/lang/en.json"),
      "utf8",
    ),
  );
  const modern: string[] = [];
  const walk = (o: unknown, keyPath: string[]) => {
    if (typeof o === "string") {
      const key = keyPath.join(".");
      if (MODERN.test(o) && !ALLOWED.some((a) => a.test(key))) {
        modern.push(`${key}: ${o}`);
      }
    } else if (o && typeof o === "object") {
      for (const [k, v] of Object.entries(o)) walk(v, [...keyPath, k]);
    }
  };
  walk(en, []);
  expect(modern).toEqual([]);
});
