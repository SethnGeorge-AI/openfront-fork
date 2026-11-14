import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { requiredCapitalTier } from "@openfront/engine-lib/configuration/CapitalTiers";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { setup } from "./util/Setup";
import { executeTicks } from "./util/utils";

describe("Fort", () => {
  test("unlocks at capital tier 2", () => {
    expect(requiredCapitalTier(UnitType.Fort)).toBe(2);
  });

  test("costs 25k each, capped at 125k, and can be built on own land", async () => {
    const game = await setup("plains", { instantBuild: true });
    game.addPlayer(new PlayerInfo("p", PlayerType.Human, null, "p"));
    game.addExecution(
      new SpawnExecution("game_id", game.player("p").info(), game.ref(10, 10)),
    );
    executeTicks(game, 60);
    const p = game.player("p");
    p.addGold(100_000_000n);
    expect(game.unitInfo(UnitType.Fort).cost(game, p)).toBe(25_000n);
    const tile = [...p.tiles()][0];
    expect(p.canBuild(UnitType.Fort, tile)).toBeTruthy();
    for (let i = 0; i < 9; i++) p.buildUnit(UnitType.Fort, tile, {});
    expect(game.unitInfo(UnitType.Fort).cost(game, p)).toBe(125_000n);
    expect(p.units(UnitType.Fort)[0].type()).toBe(UnitType.Fort);
  });
});
