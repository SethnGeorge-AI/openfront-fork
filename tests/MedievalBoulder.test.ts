import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { NukeExecution } from "@openfront/engine/execution/NukeExecution";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { setup } from "./util/Setup";
import { TestConfig } from "./util/TestConfig";
import { executeTicks } from "./util/utils";

async function twoPlayers() {
  const game = await setup("plains", {
    instantBuild: true,
    infiniteGold: true,
  });
  const info = new PlayerInfo("p", PlayerType.Human, null, "p");
  const enemyInfo = new PlayerInfo("e", PlayerType.Human, null, "e");
  game.addPlayer(info);
  game.addPlayer(enemyInfo);
  game.addExecution(
    new SpawnExecution("game_id", info, game.ref(10, 10)),
    new SpawnExecution("game_id", enemyInfo, game.ref(90, 90)),
  );
  executeTicks(game, 60); // past spawn immunity
  (game.config() as TestConfig).setBoulderRange(60);
  const p = game.player("p");
  const e = game.player("e");
  // Enemy land at 40..60 x 10..20 (40-60 tiles from the trebuchet at 10,10).
  for (let x = 40; x <= 80; x++)
    for (let y = 8; y <= 14; y++) e.conquer(game.ref(x, y));
  p.buildUnit(UnitType.MissileSilo, game.ref(10, 10), {});
  return { game, p, e };
}

describe("Boulder (atom bomb) from a trebuchet (missile silo)", () => {
  test("costs 150k", async () => {
    const game = await setup("plains", {});
    const p = game.addPlayer(new PlayerInfo("p", PlayerType.Human, null, "p"));
    expect(game.unitInfo(UnitType.AtomBomb).cost(game, p)).toBe(150_000n);
  });

  test("reaches 60 tiles, not 70", async () => {
    const { game, p } = await twoPlayers();
    expect(p.canBuild(UnitType.AtomBomb, game.ref(60, 10))).toBe(
      game.ref(10, 10),
    );
    expect(p.canBuild(UnitType.AtomBomb, game.ref(80, 10))).toBe(false);
  });

  test("smashes buildings but takes no land", async () => {
    const { game, p, e } = await twoPlayers();
    const target = game.ref(50, 11);
    // TestConfig shrinks every blast to radius 1: aim straight at the city.
    const city = e.buildUnit(UnitType.City, target, {});
    const far = e.buildUnit(UnitType.City, game.ref(70, 11), {});
    const tilesBefore = e.numTilesOwned();
    game.addExecution(new NukeExecution(UnitType.AtomBomb, p, target));
    executeTicks(game, 150);
    expect(city.isActive()).toBe(false);
    expect(far.isActive()).toBe(true);
    expect(e.numTilesOwned()).toBe(tilesBefore);
    expect(game.owner(target)).toBe(e);
    expect(game.isLand(target)).toBe(true);
    expect(game.hasFallout(target)).toBe(false);
  });

  test("a boulder on unowned land does not throw", async () => {
    const { game, p } = await twoPlayers();
    game.addExecution(
      new NukeExecution(UnitType.AtomBomb, p, game.ref(30, 30)),
    );
    expect(() => executeTicks(game, 150)).not.toThrow();
  });
});
