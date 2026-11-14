import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { NukeExecution } from "@openfront/engine/execution/NukeExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "../util/Setup";
import { constructionExecution } from "../util/utils";

function launchNukeAt(game: Game, player: Player, target: TileRef): void {
  game.addExecution(new NukeExecution(UnitType.AtomBomb, player, target, null));
  // init + build
  game.executeNextTick();
  game.executeNextTick();
}

function tickUntilNukeLands(game: Game, maxTicks = 50): void {
  for (let i = 0; i < maxTicks; i++) {
    game.executeNextTick();
  }
}

describe("Water Nukes", () => {
  let game: Game;
  let player: Player;
  const info = new PlayerInfo("p", PlayerType.Human, null, "p");

  describe("when waterNukes is enabled", () => {
    beforeEach(async () => {
      game = await setup(
        "plains",
        {
          infiniteGold: true,
          instantBuild: true,
          waterNukes: true,
        },
        [info],
      );
      player = game.player(info.id);
      player.conquer(game.ref(1, 1));

      // Build a missile silo
      constructionExecution(game, player, 1, 1, UnitType.MissileSilo);
    });

    test("queueWaterConversion skips tiles conquered before flush", () => {
      // Pick an unowned land tile and queue it for water conversion directly
      const target = game.ref(10, 10);
      expect(game.isLand(target)).toBe(true);
      expect(game.hasOwner(target)).toBe(false);

      // Queue the tile for water conversion (simulates nuke queueing)
      game.queueWaterConversion(target);

      // Another actor conquers the tile before the tick flushes the queue
      player.conquer(target);
      expect(game.hasOwner(target)).toBe(true);

      // Flush: the pending conversion should be skipped because the tile is now owned
      game.executeNextTick();

      // Tile should remain land and owned
      expect(game.isLand(target)).toBe(true);
      expect(game.hasOwner(target)).toBe(true);
      expect(game.isWater(target)).toBe(false);
    });

    test("single water tile converts minimap and provides water component to shoreline", async () => {
      const navGame = await setup(
        "plains",
        {
          infiniteGold: true,
          instantBuild: true,
          waterNukes: true,
          disableNavMesh: false,
        },
        [info],
      );
      const target = navGame.ref(10, 10);
      const shoreSameMini = navGame.ref(10, 11); // shares minimap tile (5, 5) with target
      const shoreAdjacentMini = navGame.ref(10, 9); // in adjacent minimap tile (5, 4)

      // Baseline: verify plains map has no initial shoreline or water component here
      expect(navGame.isLand(target)).toBe(true);
      expect(navGame.isShoreline(shoreSameMini)).toBe(false);
      expect(navGame.getWaterComponent(shoreSameMini)).toBeNull();
      expect(navGame.isShoreline(shoreAdjacentMini)).toBe(false);
      expect(navGame.getWaterComponent(shoreAdjacentMini)).toBeNull();

      navGame.queueWaterConversion(target);
      navGame.executeNextTick();

      expect(navGame.isWater(target)).toBe(true);

      const miniX = Math.floor(navGame.x(target) / 2);
      const miniY = Math.floor(navGame.y(target) / 2);
      const miniTile = navGame.miniMap().ref(miniX, miniY);
      expect(navGame.miniMap().isWater(miniTile)).toBe(true);

      // Target water tile has a valid positive water component
      const component = navGame.getWaterComponent(target);
      expect(component).not.toBeNull();
      expect(component).toBeGreaterThan(0);

      // Branch 1: shoreline tile sharing the same 2x2 minimap tile (5, 5)
      expect(navGame.isShoreline(shoreSameMini)).toBe(true);
      expect(navGame.getWaterComponent(shoreSameMini)).toBe(component);

      // Branch 2: shoreline tile in an adjacent 2x2 minimap tile (5, 4), exercising neighbor search
      expect(navGame.miniMap().isLand(navGame.miniMap().ref(5, 4))).toBe(true);
      expect(navGame.isShoreline(shoreAdjacentMini)).toBe(true);
      expect(navGame.getWaterComponent(shoreAdjacentMini)).toBe(component);

      // Verify a port constructed on the shoreline correctly resolves the component
      const navPlayer = navGame.player(info.id);
      navPlayer.conquer(shoreSameMini);
      constructionExecution(navGame, navPlayer, 10, 11, UnitType.Port);
      expect(navGame.getWaterComponent(shoreSameMini)).toBe(component);
    });

    test("water graph rebuild waits until the tick after terrain conversion", async () => {
      const navGame = await setup(
        "plains",
        { waterNukes: true, disableNavMesh: false },
        [],
      );

      // Make the rebuild interval already elapsed, matching a nuke during an
      // established game. Convert a complete minimap cell so the graph dirties.
      for (let i = 0; i < 21; i++) navGame.executeNextTick();
      for (let y = 50; y < 52; y++) {
        for (let x = 50; x < 52; x++) {
          navGame.queueWaterConversion(navGame.ref(x, y));
        }
      }

      const versionBefore = navGame.waterGraphVersion();
      navGame.executeNextTick();
      expect(navGame.waterGraphVersion()).toBe(versionBefore);

      navGame.executeNextTick();
      expect(navGame.waterGraphVersion()).toBe(versionBefore + 1);
    });
  });

  describe("when waterNukes is disabled (default)", () => {
    beforeEach(async () => {
      game = await setup(
        "plains",
        {
          infiniteGold: true,
          instantBuild: true,
          waterNukes: false,
        },
        [info],
      );
      player = game.player(info.id);
      player.conquer(game.ref(1, 1));

      constructionExecution(game, player, 1, 1, UnitType.MissileSilo);
    });

    test("waterGraphVersion does not change", () => {
      const versionBefore = game.waterGraphVersion();
      const target = game.ref(10, 10);

      launchNukeAt(game, player, target);
      tickUntilNukeLands(game);

      expect(game.waterGraphVersion()).toBe(versionBefore);
    });
  });
});
