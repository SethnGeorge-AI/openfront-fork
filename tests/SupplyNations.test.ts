import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { NationStructureBehavior } from "@openfront/engine/execution/nation/NationStructureBehavior";
import { findJuiciestTarget } from "@openfront/engine/execution/nation/NationUtils";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { setup } from "./util/Setup";
import { executeTicks } from "./util/utils";

// Same corridor map as Supply.test.ts: A (200 tiles) joined to B (100) by a
// 3-tile corridor at y 10; the nation's city sits in A.
async function corridorNation() {
  const game = await setup("plains", { instantBuild: true });
  const ni = new PlayerInfo("n", PlayerType.Nation, null, "n");
  const ei = new PlayerInfo("e", PlayerType.Human, null, "e");
  game.addPlayer(ni);
  game.addPlayer(ei);
  game.addExecution(
    new SpawnExecution("game_id", ni, game.ref(5, 10)),
    new SpawnExecution("game_id", ei, game.ref(70, 70)),
  );
  executeTicks(game, 60);
  const n = game.player("n");
  const e = game.player("e");
  const own = (x: number, y: number) => {
    if (game.owner(game.ref(x, y)) !== n) n.conquer(game.ref(x, y));
  };
  for (let x = 0; x <= 9; x++) for (let y = 0; y <= 19; y++) own(x, y);
  for (let x = 10; x <= 12; x++) own(x, 10);
  for (let x = 13; x <= 22; x++) for (let y = 5; y <= 14; y++) own(x, y);
  n.buildUnit(UnitType.City, game.ref(2, 10), {});
  n.addGold(100_000_000n);
  return { game, n, e };
}

describe("nations use supply", () => {
  test("a nation with a cut-off pocket builds a Fort in it", async () => {
    const { game, n, e } = await corridorNation();
    e.conquer(game.ref(11, 10));
    executeTicks(game, 12);
    expect(n.cutOffTiles()).toBeGreaterThan(0);
    const behavior = new NationStructureBehavior(new PseudoRandom(1), game, n);
    (behavior as any).maybeBuildFort(true);
    executeTicks(game, 5);
    const forts = n.units(UnitType.Fort);
    expect(forts).toHaveLength(1);
    expect(game.isCutOff(forts[0].tile())).toBe(true);
    // One at a time, and none when nothing is cut off.
    expect((behavior as any).maybeBuildFort(true)).toBe(false);
  });

  test("a nation with nothing cut off and a source nearby builds no Fort", async () => {
    const { game, n } = await corridorNation();
    n.buildUnit(UnitType.City, game.ref(18, 10), {});
    executeTicks(game, 12);
    const behavior = new NationStructureBehavior(new PseudoRandom(1), game, n);
    expect((behavior as any).maybeBuildFort(false)).toBe(false);
  });

  test("a nation with land far from any source builds a Fort there", async () => {
    const { game, n } = await corridorNation();
    for (let x = 60; x < 80; x++)
      for (let y = 60; y < 80; y++) n.conquer(game.ref(x, y));
    const behavior = new NationStructureBehavior(new PseudoRandom(1), game, n);
    let built = false;
    for (let i = 0; i < 20 && !built; i++)
      built = (behavior as any).maybeBuildFort(false);
    expect(built).toBe(true);
    executeTicks(game, 5);
    const [fort] = n.units(UnitType.Fort);
    expect(game.x(fort.tile())).toBeGreaterThanOrEqual(40);
  });

  test("target scoring ranks the enemy with cut-off land above an identical one", async () => {
    const { game, e } = await corridorNation();
    game.addPlayer(new PlayerInfo("f", PlayerType.Human, null, "f"));
    const f = game.player("f");
    for (let x = 30; x < 40; x++)
      for (let y = 30; y < 40; y++) {
        e.conquer(game.ref(x, y));
        f.conquer(game.ref(x + 30, y));
      }
    // Identical in tiles, so only the cut-off share can separate them.
    for (let x = 0; e.numTilesOwned() < f.numTilesOwned(); x++)
      e.conquer(game.ref(x % 90, 51));
    for (let x = 0; f.numTilesOwned() < e.numTilesOwned(); x++)
      f.conquer(game.ref(x % 90, 50));
    expect(e.numTilesOwned()).toBe(f.numTilesOwned());
    vi.spyOn(e, "cutOffTiles").mockReturnValue(
      Math.floor(e.numTilesOwned() * 0.3),
    );
    vi.spyOn(f, "cutOffTiles").mockReturnValue(0);
    e.setTroops(1000);
    f.setTroops(1000);
    expect(findJuiciestTarget(game, [f, e])).toBe(e);
    expect(findJuiciestTarget(game, [e, f])).toBe(e);
  });
});
