import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { GameConfig } from "@openfront/engine-api/Schemas";
import {
  SUPPLY_DRAIN_RATE,
  SUPPLY_DRAIN_INTERVAL,
} from "@openfront/engine-lib/configuration/Supply";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { roundTrip } from "./util/Snapshot";
import { executeTicks } from "./util/utils";

// Territory of p: A = x 0..9, y 0..19 (200 tiles, holds the spawn blob),
// a 3-tile corridor at y 10 (x 10..12), B = x 13..22, y 5..14 (100 tiles).
// Cutting the corridor's middle tile leaves A+1 = 201 and B+1 = 101.
const CUT = { x: 11, y: 10 };

async function corridorGame(config: Partial<GameConfig> = {}) {
  const game = await setup("plains", { instantBuild: true, ...config });
  const pi = new PlayerInfo("p", PlayerType.Human, null, "p");
  const ei = new PlayerInfo("e", PlayerType.Human, null, "e");
  game.addPlayer(pi);
  game.addPlayer(ei);
  game.addExecution(
    new SpawnExecution("game_id", pi, game.ref(5, 10)),
    new SpawnExecution("game_id", ei, game.ref(70, 70)),
  );
  executeTicks(game, 60); // past spawn immunity
  const p = game.player("p");
  const e = game.player("e");
  const own = (x: number, y: number) => {
    if (game.owner(game.ref(x, y)) !== p) p.conquer(game.ref(x, y));
  };
  for (let x = 0; x <= 9; x++) for (let y = 0; y <= 19; y++) own(x, y);
  for (let x = 10; x <= 12; x++) own(x, 10);
  for (let x = 13; x <= 22; x++) for (let y = 5; y <= 14; y++) own(x, y);
  const bTiles = () => {
    const out: number[] = [];
    for (let x = 12; x <= 22; x++)
      for (let y = 5; y <= 14; y++)
        if (game.owner(game.ref(x, y)) === p) out.push(game.ref(x, y));
    return out;
  };
  const aTiles = () => [...p.tiles()].filter((t) => game.x(t) <= 10);
  const cut = () => e.conquer(game.ref(CUT.x, CUT.y));
  return { game, p, e, aTiles, bTiles, cut };
}

const cutCount = (game: Game, tiles: number[]) =>
  tiles.filter((t) => game.isCutOff(t)).length;

// Troops lost beyond normal growth on the next drain tick, starting it with
// `troops`. The drain comes before growth, so growth is taken at the level
// left after `drain`. The engine ticks with the pre-increment tick count.
function drainOnDrainTick(
  game: Game,
  p: Player,
  troops: number,
  drain: number,
): number {
  while (game.ticks() % SUPPLY_DRAIN_INTERVAL !== 0) game.executeNextTick();
  p.setTroops(troops - drain);
  const growth = game.config().troopIncreaseRate(p);
  p.setTroops(troops);
  game.executeNextTick();
  return troops + growth - p.troops();
}

describe("Supply", () => {
  test("cut corridor marks the far cluster", async () => {
    const { game, p, aTiles, bTiles, cut } = await corridorGame();
    p.buildUnit(UnitType.City, game.ref(3, 3), {});
    executeTicks(game, 25);
    expect(p.cutOffTiles()).toBe(0);
    cut();
    executeTicks(game, 25);
    const b = bTiles();
    expect(b.length).toBe(101);
    expect(cutCount(game, b)).toBe(b.length);
    expect(cutCount(game, aTiles())).toBe(0);
    expect(p.cutOffTiles()).toBe(b.length);
  });

  test("drain", async () => {
    const { game, p, cut } = await corridorGame();
    p.buildUnit(UnitType.City, game.ref(3, 3), {});
    cut();
    executeTicks(game, 25);
    expect(p.cutOffTiles()).toBe(101);
    expect(p.numTilesOwned()).toBe(302);
    const expected = Math.floor(
      (100_000 * SUPPLY_DRAIN_RATE * p.cutOffTiles()) / p.numTilesOwned(),
    );
    expect(Math.abs(expected - 500)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(drainOnDrainTick(game, p, 100_000, expected) - expected),
    ).toBeLessThanOrEqual(1);
  });

  test("fort completion rescues a pocket", async () => {
    const { game, p, bTiles, cut } = await corridorGame();
    p.buildUnit(UnitType.City, game.ref(3, 3), {});
    cut();
    executeTicks(game, 25);
    expect(cutCount(game, bTiles())).toBe(101);
    p.buildUnit(UnitType.Fort, game.ref(18, 10), {});
    executeTicks(game, 25);
    expect(cutCount(game, bTiles())).toBe(0);
    expect(p.cutOffTiles()).toBe(0);
  });

  test("no sources: largest cluster supplied", async () => {
    const { game, p, aTiles, bTiles, cut } = await corridorGame();
    executeTicks(game, 25);
    expect(p.cutOffTiles()).toBe(0);
    expect(drainOnDrainTick(game, p, 100_000, 0)).toBeLessThanOrEqual(1);
    cut();
    executeTicks(game, 25);
    expect(cutCount(game, aTiles())).toBe(0);
    expect(cutCount(game, bTiles())).toBe(101);
  });

  test("offline fort does not supply", async () => {
    const { game, p, bTiles, cut } = await corridorGame({ capitals: true });
    executeTicks(game, 2);
    expect(p.units(UnitType.Capital)[0]?.level()).toBe(1);
    p.buildUnit(UnitType.Fort, game.ref(18, 10), {});
    cut();
    executeTicks(game, 25);
    expect(game.config().isStructureOffline(p.units(UnitType.Fort)[0])).toBe(
      true,
    );
    expect(cutCount(game, bTiles())).toBe(101);
  });

  test("reconnect clears", async () => {
    const { game, p, bTiles, cut } = await corridorGame();
    p.buildUnit(UnitType.City, game.ref(3, 3), {});
    cut();
    executeTicks(game, 25);
    expect(cutCount(game, bTiles())).toBe(101);
    p.conquer(game.ref(CUT.x, CUT.y));
    executeTicks(game, 25);
    expect(cutCount(game, bTiles())).toBe(0);
    expect(p.cutOffTiles()).toBe(0);
  });

  test("instant annex unchanged", async () => {
    const { game, p, e } = await corridorGame();
    // A 3x3 pocket of p at 50..52, ringed by e.
    for (let x = 49; x <= 53; x++)
      for (let y = 49; y <= 53; y++) e.conquer(game.ref(x, y));
    for (let x = 50; x <= 52; x++)
      for (let y = 50; y <= 52; y++) p.conquer(game.ref(x, y));
    executeTicks(game, 25);
    expect(game.owner(game.ref(51, 51))).toBe(e);
  });

  test("supply state survives a snapshot round trip", async () => {
    const { game, p, cut } = await corridorGame();
    p.buildUnit(UnitType.City, game.ref(3, 3), {});
    cut();
    executeTicks(game, 25);
    const { restored } = await roundTrip(game, "plains");
    expect(restored.player("p").cutOffTiles()).toBe(p.cutOffTiles());
  });
});
