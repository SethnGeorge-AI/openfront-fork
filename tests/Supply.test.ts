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
    const cutSet = (g: Game) =>
      [...g.player("p").tiles()].filter((t) => g.isCutOff(t)).sort();
    expect(cutSet(game).length).toBe(101);
    expect(cutSet(restored)).toEqual(cutSet(game));
    const hash = (g: Game) => (g as unknown as { hash(): number }).hash();
    for (let i = 0; i < 30; i++) {
      game.executeNextTick();
      restored.executeNextTick();
      expect(hash(restored)).toBe(hash(game));
    }
  });

  test("land with a hole and nothing cut off skips the flood", async () => {
    const { game, p, aTiles } = await corridorGame();
    p.buildUnit(UnitType.City, game.ref(3, 3), {});
    // An unowned 3x3 hole inside A gives p a second border cluster.
    for (let x = 3; x <= 5; x++)
      for (let y = 12; y <= 14; y++) p.relinquish(game.ref(x, y));
    const setCutOff = vi.spyOn(game, "setCutOff");
    p.markSupplyDirty();
    executeTicks(game, 25);
    expect(game.owner(game.ref(4, 13)).isPlayer()).toBe(false);
    expect(setCutOff).not.toHaveBeenCalled();
    expect(p.cutOffTiles()).toBe(0);
    expect(cutCount(game, [...p.tiles()])).toBe(0);
    expect(aTiles().length).toBe(192);
  });

  test("drain never exceeds the full rate after the pocket is lost", async () => {
    const { game, p, e, cut } = await corridorGame();
    p.buildUnit(UnitType.City, game.ref(3, 3), {});
    cut();
    executeTicks(game, 25);
    expect(p.cutOffTiles()).toBe(101);
    while (game.ticks() % SUPPLY_DRAIN_INTERVAL !== 0) game.executeNextTick();
    // The enemy takes the pocket and most of A: 101 stale cut-off tiles
    // against 50 owned, before the supply pass reruns.
    for (const t of [...p.tiles()])
      if (game.x(t) > 4 || game.y(t) > 9) e.conquer(t);
    expect(p.numTilesOwned()).toBe(50);
    expect(p.cutOffTiles()).toBe(101);
    const troops = 100_000;
    const cap = Math.floor(troops * SUPPLY_DRAIN_RATE);
    p.setTroops(troops - cap);
    const growth = game.config().troopIncreaseRate(p);
    p.setTroops(troops);
    game.executeNextTick();
    expect(troops + growth - p.troops()).toBeLessThanOrEqual(cap + 1);
  });

  test("capital tier drop cuts a Fort-supplied pocket off again", async () => {
    const { game, p, bTiles, cut } = await corridorGame({ capitals: true });
    executeTicks(game, 2);
    const capital = p.units(UnitType.Capital)[0];
    capital.increaseLevel();
    expect(capital.level()).toBe(2);
    p.buildUnit(UnitType.Fort, game.ref(18, 10), {});
    cut();
    executeTicks(game, 25);
    // Positive control: tier 2 keeps the Fort online.
    expect(cutCount(game, bTiles())).toBe(0);
    capital.decreaseLevel();
    executeTicks(game, 25);
    expect(cutCount(game, bTiles())).toBe(101);
    expect(p.cutOffTiles()).toBe(101);
  });
});

test("no sources: the largest remaining cluster is supplied when the largest is annexed", async () => {
  const game = await setup("plains", { instantBuild: true });
  const pi = new PlayerInfo("p", PlayerType.Human, null, "p");
  const ei = new PlayerInfo("e", PlayerType.Human, null, "e");
  game.addPlayer(pi);
  game.addPlayer(ei);
  game.addExecution(
    new SpawnExecution("game_id", pi, game.ref(30, 30)),
    new SpawnExecution("game_id", ei, game.ref(80, 80)),
  );
  executeTicks(game, 60);
  const p = game.player("p");
  const e = game.player("e");
  // A = x 25..35, y 25..35 (121 tiles) ringed by e; B = x 60..64, y 10..14
  // (25 tiles); C = x 60..62, y 30..32 (9 tiles).
  for (let x = 23; x <= 37; x++)
    for (let y = 23; y <= 37; y++) {
      const inA = x >= 25 && x <= 35 && y >= 25 && y <= 35;
      const t = game.ref(x, y);
      if (inA && game.owner(t) !== p) p.conquer(t);
      if (!inA && game.owner(t) !== e) e.conquer(t);
    }
  for (let x = 60; x <= 64; x++)
    for (let y = 10; y <= 14; y++) p.conquer(game.ref(x, y));
  for (let x = 60; x <= 62; x++)
    for (let y = 30; y <= 32; y++) p.conquer(game.ref(x, y));
  expect(p.units(UnitType.City, UnitType.Capital, UnitType.Fort).length).toBe(
    0,
  );
  const setCutOffTiles = vi.spyOn(p, "setCutOffTiles");
  executeTicks(game, 25);
  expect(game.owner(game.ref(30, 30))).toBe(e);
  expect(p.numTilesOwned()).toBe(34);
  // Only C is ever cut off, including on the pass that annexed A.
  expect(setCutOffTiles).toHaveBeenCalled();
  for (const [n] of setCutOffTiles.mock.calls) expect(n).toBe(9);
  expect(game.isCutOff(game.ref(62, 12))).toBe(false);
  expect(game.isCutOff(game.ref(61, 31))).toBe(true);
});
