import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  PlagueExecution,
  isPlagueOn,
} from "@openfront/engine/execution/PlagueExecution";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { setup } from "./util/Setup";
import { expectSnapshotRoundTrip } from "./util/Snapshot";
import { executeTicks } from "./util/utils";

async function threePlayers() {
  const game = await setup("plains", { instantBuild: true });
  const infos = ["p", "e", "a"].map(
    (id) => new PlayerInfo(id, PlayerType.Human, null, id),
  );
  for (const i of infos) game.addPlayer(i);
  game.addExecution(
    new SpawnExecution("game_id", infos[0], game.ref(10, 10)),
    new SpawnExecution("game_id", infos[1], game.ref(60, 60)),
    new SpawnExecution("game_id", infos[2], game.ref(90, 10)),
  );
  executeTicks(game, 60); // past spawn immunity
  const p = game.player("p");
  const e = game.player("e");
  const a = game.player("a");
  p.addGold(100_000_000n);
  return { game, p, e, a };
}

describe("Plague (MIRV)", () => {
  test("drains about 40% of the target's troops over 300 ticks", async () => {
    const { game, p, e } = await threePlayers();
    e.setTroops(100_000);
    const goldBefore = p.gold();
    game.addExecution(new PlagueExecution(p, e.spawnTile()!));
    executeTicks(game, 2); // init, then launch
    expect(isPlagueOn(game, e)).toBe(true);
    expect(p.gold()).toBeLessThan(goldBefore); // paid the MIRV price
    // Troop growth is separate; measure the plague by its own total.
    let drained = 0;
    for (let i = 0; i < 300; i++) {
      const before = e.troops();
      game.executeNextTick();
      const growth = game.config().troopIncreaseRate(e);
      drained += Math.max(0, before + growth - e.troops());
    }
    expect(drained).toBeGreaterThan(38_000);
    expect(drained).toBeLessThan(42_000);
    expect(isPlagueOn(game, e)).toBe(false);
  });

  test("cannot target an ally", async () => {
    const { p, a } = await threePlayers();
    const req = p.createAllianceRequest(a);
    req?.accept();
    expect(p.canBuild(UnitType.MIRV, a.spawnTile()!)).toBe(false);
  });

  test("a second plague at an infected player is refused", async () => {
    const { game, p, e } = await threePlayers();
    expect(p.canBuild(UnitType.MIRV, e.spawnTile()!)).not.toBe(false);
    game.addExecution(new PlagueExecution(p, e.spawnTile()!));
    executeTicks(game, 2);
    expect(p.canBuild(UnitType.MIRV, e.spawnTile()!)).toBe(false);
  });

  test("ends cleanly when the target is wiped out", async () => {
    const { game, p, e } = await threePlayers();
    game.addExecution(new PlagueExecution(p, e.spawnTile()!));
    executeTicks(game, 2);
    for (const t of Array.from(e.tiles())) p.conquer(t);
    expect(() => executeTicks(game, 20)).not.toThrow();
    expect(isPlagueOn(game, e)).toBe(false);
    expect(e.troops()).toBeGreaterThanOrEqual(0);
  });

  test("survives a snapshot mid-drain", async () => {
    const { game, p, e } = await threePlayers();
    game.addExecution(new PlagueExecution(p, e.spawnTile()!));
    executeTicks(game, 50);
    await expectSnapshotRoundTrip(game, "plains", 260);
  });

  test("stops when the target becomes an ally", async () => {
    const { game, p, e } = await threePlayers();
    game.addExecution(new PlagueExecution(p, e.spawnTile()!));
    executeTicks(game, 10);
    expect(isPlagueOn(game, e)).toBe(true);
    p.createAllianceRequest(e)?.accept();
    executeTicks(game, 2);
    expect(isPlagueOn(game, e)).toBe(false);
  });

  test("marks the target as plagued for the map tint while it lasts", async () => {
    const { game, p, e } = await threePlayers();
    expect(e.isPlagued()).toBe(false);
    game.addExecution(new PlagueExecution(p, e.spawnTile()!));
    executeTicks(game, 2);
    expect(e.isPlagued()).toBe(true);
    expect((e as any).toFullUpdate().plagued).toBe(true);
    executeTicks(game, 305);
    expect(e.isPlagued()).toBe(false);
    expect((e as any).toFullUpdate().plagued).toBe(false);
  });

  test("the plagued mark survives a snapshot", async () => {
    const { game, p, e } = await threePlayers();
    game.addExecution(new PlagueExecution(p, e.spawnTile()!));
    executeTicks(game, 20);
    const restored = await expectSnapshotRoundTrip(game, "plains", 5);
    expect(restored.player("e").isPlagued()).toBe(true);
  });
});
