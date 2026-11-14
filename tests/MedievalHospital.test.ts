import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  hospitalPlagueResistance,
  hospitalTroopBonus,
  requiredCapitalTier,
} from "@openfront/engine-lib/configuration/CapitalTiers";
import { PlagueExecution } from "@openfront/engine/execution/PlagueExecution";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { executeTicks } from "./util/utils";

async function twoPlayers() {
  const game = await setup("plains", { instantBuild: true });
  const p = new PlayerInfo("p", PlayerType.Human, null, "p");
  const e = new PlayerInfo("e", PlayerType.Human, null, "e");
  game.addPlayer(p);
  game.addPlayer(e);
  game.addExecution(
    new SpawnExecution("game_id", p, game.ref(10, 10)),
    new SpawnExecution("game_id", e, game.ref(60, 60)),
  );
  executeTicks(game, 60); // past spawn immunity
  return { game, p: game.player("p"), e: game.player("e") };
}

// Claim a strip for hospitals 16 tiles apart (claim before measuring:
// more land raises the troop cap and so the growth rate).
function claimSites(game: Game, player: Player, n: number) {
  for (let i = 0; i < n; i++) {
    for (let dx = 0; dx < 3; dx++)
      player.conquer(game.ref(20 + i * 16 + dx, 90));
  }
}
function buildHospitals(game: Game, player: Player, n: number) {
  for (let i = 0; i < n; i++) {
    player.buildUnit(UnitType.Hospital, game.ref(21 + i * 16, 90), {});
  }
}

describe("Hospital", () => {
  test("unlocks at capital tier 2", () => {
    expect(requiredCapitalTier(UnitType.Hospital)).toBe(2);
  });

  test("bonus helpers: +1% growth each, 10% plague resistance each up to 50%", () => {
    expect(hospitalTroopBonus(0)).toBe(1);
    expect(hospitalTroopBonus(3)).toBeCloseTo(1.03);
    expect(hospitalPlagueResistance(0)).toBe(0);
    expect(hospitalPlagueResistance(2)).toBeCloseTo(0.2);
    expect(hospitalPlagueResistance(7)).toBeCloseTo(0.5);
  });

  test("each hospital adds 1% troop growth", async () => {
    const { game, p } = await twoPlayers();
    claimSites(game, p, 3);
    p.setTroops(10_000);
    const base = game.config().troopIncreaseRate(p);
    buildHospitals(game, p, 3);
    expect(game.config().troopIncreaseRate(p)).toBeCloseTo(base * 1.03, 6);
  });

  test("hospitals cut plague losses by 10% each", async () => {
    const run = async (hospitals: number) => {
      const { game, p, e } = await twoPlayers();
      claimSites(game, e, 2);
      buildHospitals(game, e, hospitals);
      e.setTroops(100_000);
      p.addGold(100_000_000n);
      game.addExecution(new PlagueExecution(p, e.spawnTile()!));
      executeTicks(game, 2);
      let drained = 0;
      for (let i = 0; i < 300; i++) {
        const before = e.troops();
        game.executeNextTick();
        drained += Math.max(
          0,
          before + game.config().troopIncreaseRate(e) - e.troops(),
        );
      }
      return drained;
    };
    const none = await run(0);
    const two = await run(2);
    expect(two / none).toBeGreaterThan(0.77);
    expect(two / none).toBeLessThan(0.83);
  });
});
