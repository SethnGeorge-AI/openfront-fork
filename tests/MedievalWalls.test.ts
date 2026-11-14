import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { TerrainType } from "@openfront/engine-api/game/GameTypes";
import { GameConfig } from "@openfront/engine-api/Schemas";
import { EngineConfig } from "@openfront/engine/configuration/EngineConfig";
import { defenderHasWallsNearby } from "@openfront/engine/execution/AttackExecution";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { executeTicks } from "./util/utils";

async function spawned(config: Parameters<typeof setup>[1] = {}) {
  const game = await setup("plains", { instantBuild: true, ...config });
  const info = new PlayerInfo("p", PlayerType.Human, null, "p");
  const enemyInfo = new PlayerInfo("e", PlayerType.Human, null, "e");
  game.addPlayer(info);
  game.addPlayer(enemyInfo);
  game.addExecution(
    new SpawnExecution("game_id", info, game.ref(20, 20)),
    new SpawnExecution("game_id", enemyInfo, game.ref(80, 80)),
  );
  executeTicks(game, 3);
  return { game, player: game.player("p"), enemy: game.player("e") };
}

// A patch 25 tiles from the spawn: structures need 15 tiles spacing.
function farPatch(game: Game, player: Player) {
  for (let x = 43; x <= 47; x++) {
    for (let y = 18; y <= 22; y++) player.conquer(game.ref(x, y));
  }
  return game.ref(45, 20);
}

describe("Stone Walls", () => {
  test("the hydrogen bomb is always disabled", async () => {
    const { game } = await spawned();
    expect(game.config().isUnitDisabled(UnitType.HydrogenBomb)).toBe(true);
  });

  test("walls need capital tier 2", async () => {
    const { game, player } = await spawned({ capitals: true });
    player.addGold(1_000_000n);
    const t = farPatch(game, player);
    expect(player.canBuild(UnitType.Walls, t)).toBe(false);
    player.units(UnitType.Capital)[0].increaseLevel();
    expect(player.canBuild(UnitType.Walls, t)).not.toBe(false);
  });

  test("walls cost 25k, then 50k", async () => {
    const { game, player } = await spawned();
    const cost = () => game.unitInfo(UnitType.Walls).cost(game, player);
    expect(cost()).toBe(25_000n);
    player.buildUnit(UnitType.Walls, farPatch(game, player), {});
    expect(cost()).toBe(50_000n);
  });

  test("walls on a conquered tile are destroyed, not captured", async () => {
    const { game, player, enemy } = await spawned();
    const t = farPatch(game, player);
    const walls = player.buildUnit(UnitType.Walls, t, {});
    enemy.conquer(t);
    executeTicks(game, 2);
    expect(walls.isActive()).toBe(false);
    expect(enemy.units(UnitType.Walls)).toHaveLength(0);
  });

  test("walls defend tiles within 15 tiles", async () => {
    const { game, player } = await spawned();
    const t = farPatch(game, player);
    player.buildUnit(UnitType.Walls, t, {});
    expect(defenderHasWallsNearby(game, game.ref(45 + 10, 20), player)).toBe(
      true,
    );
    expect(defenderHasWallsNearby(game, game.ref(45 + 20, 20), player)).toBe(
      false,
    );
  });

  test("walls defend 1.5x harder than a defense post", () => {
    const config = new EngineConfig({} as GameConfig, false);
    const run = (post: boolean, walls: boolean) =>
      config.attackLogic({
        terrain: TerrainType.Plains,
        attackTroops: 10_000,
        attacker: { type: PlayerType.Human, numTiles: 20_000 },
        defender: {
          type: PlayerType.Human,
          numTiles: 20_000,
          troops: 10_000,
          isTraitor: false,
          isDisconnectedTeammate: false,
        },
        defenderHasDefensePost: post,
        defenderHasWalls: walls,
        falloutRatio: null,
        borderSize: 100,
      });
    const post = run(true, false);
    const walls = run(false, true);
    expect(walls.attackerTroopLoss).toBeCloseTo(
      post.attackerTroopLoss * 1.5,
      5,
    );
    expect(walls.tickFraction).toBeGreaterThan(post.tickFraction);
  });
});
