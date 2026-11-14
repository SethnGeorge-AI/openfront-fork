import {
  PlayerInfo,
  PlayerType,
  TerrainType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { GameConfig } from "@openfront/engine-api/Schemas";
import {
  CUT_OFF_COST_MULT,
  CUT_OFF_LOSS_MULT,
  NEAR_SUPPLY_MULT,
} from "@openfront/engine-lib/configuration/Supply";
import {
  AttackLogicInput,
  EngineConfig,
} from "@openfront/engine/configuration/EngineConfig";
import {
  AttackExecution,
  defenderNearSupply,
} from "@openfront/engine/execution/AttackExecution";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { setup } from "./util/Setup";
import { UseRealAttackLogic } from "./util/TestConfig";
import { executeTicks } from "./util/utils";

const config = new EngineConfig({} as GameConfig, false);
const base = (over: Partial<AttackLogicInput> = {}): AttackLogicInput => ({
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
  defenderHasDefensePost: false,
  falloutRatio: null,
  borderSize: 100,
  ...over,
});

describe("supply combat modifiers", () => {
  test("cut-off defender: attacker loses and spends half", () => {
    const a = config.attackLogic(base());
    const b = config.attackLogic(base({ defenderCutOff: true }));
    expect(b.attackerTroopLoss).toBeCloseTo(
      a.attackerTroopLoss * CUT_OFF_LOSS_MULT,
      6,
    );
    expect(b.tickFraction).toBeCloseTo(a.tickFraction * CUT_OFF_COST_MULT, 6);
    expect(b.defenderTroopLoss).toBe(a.defenderTroopLoss);
  });

  test("supplied defender near a source: x1.15", () => {
    const a = config.attackLogic(base());
    const b = config.attackLogic(base({ defenderNearSupply: true }));
    expect(b.attackerTroopLoss).toBeCloseTo(
      a.attackerTroopLoss * NEAR_SUPPLY_MULT,
      6,
    );
    expect(b.tickFraction).toBeCloseTo(a.tickFraction * NEAR_SUPPLY_MULT, 6);
    expect(b.defenderTroopLoss).toBe(a.defenderTroopLoss);
  });

  test("terra nullius ignores both flags", () => {
    const a = config.attackLogic(base({ defender: null }));
    const b = config.attackLogic(
      base({ defender: null, defenderCutOff: true, defenderNearSupply: true }),
    );
    expect(b).toEqual(a);
  });
});

// p: A = x 0..9, y 0..19; corridor y 10 x 10..12; B = x 13..22, y 5..14.
async function pocketGame(cityAt: [number, number]) {
  const game = await setup(
    "plains",
    { instantBuild: true },
    [],
    undefined,
    UseRealAttackLogic,
  );
  const pi = new PlayerInfo("p", PlayerType.Human, null, "p");
  const ei = new PlayerInfo("e", PlayerType.Human, null, "e");
  game.addPlayer(pi);
  game.addPlayer(ei);
  game.addExecution(
    new SpawnExecution("game_id", pi, game.ref(5, 10)),
    new SpawnExecution("game_id", ei, game.ref(70, 70)),
  );
  executeTicks(game, 60);
  const p = game.player("p");
  const e = game.player("e");
  const own = (x: number, y: number) => {
    if (game.owner(game.ref(x, y)) !== p) p.conquer(game.ref(x, y));
  };
  for (let x = 0; x <= 9; x++) for (let y = 0; y <= 19; y++) own(x, y);
  for (let x = 10; x <= 12; x++) own(x, 10);
  for (let x = 13; x <= 22; x++) for (let y = 5; y <= 14; y++) own(x, y);
  p.buildUnit(UnitType.City, game.ref(...cityAt), {});
  // A wide front on B's west edge, which also cuts the corridor.
  for (let y = 5; y <= 14; y++) e.conquer(game.ref(12, y));
  executeTicks(game, 25);
  return { game, p, e };
}

async function tilesTaken(cityAt: [number, number]) {
  const { game, p, e } = await pocketGame(cityAt);
  p.setTroops(50_000);
  e.setTroops(50_000);
  game.addExecution(new AttackExecution(20_000, e, p.id()));
  executeTicks(game, 20);
  return [...e.tiles()].filter((t) => game.x(t) >= 13 && game.x(t) <= 22)
    .length; // pocket B only
}

describe("supply combat integration", () => {
  test("cut-off tiles fall faster than supplied ones", async () => {
    const cut = await tilesTaken([3, 3]); // B has no source
    const supplied = await tilesTaken([18, 10]); // A has no source
    expect(cut).toBeGreaterThan(supplied);
  });

  test("cut-off wins over a City in another cluster", async () => {
    const { game, p } = await pocketGame([3, 3]);
    const t = game.ref(14, 10); // 11 tiles from the City, but cut off
    expect(game.isCutOff(t)).toBe(true);
    expect(defenderNearSupply(game, t, p)).toBe(false);
    const a = game.ref(5, 10);
    expect(game.isCutOff(a)).toBe(false);
    expect(defenderNearSupply(game, a, p)).toBe(true);
  });
});

describe("near-supply sources", () => {
  test("an offline Fort gives no x1.15", async () => {
    const game = await setup("plains", { instantBuild: true, capitals: true });
    const pi = new PlayerInfo("p", PlayerType.Human, null, "p");
    game.addPlayer(pi);
    game.addExecution(new SpawnExecution("game_id", pi, game.ref(5, 10)));
    executeTicks(game, 60);
    const p = game.player("p");
    // A strip east from the spawn, far past the capital's 20-tile reach.
    for (let x = 0; x <= 60; x++)
      if (game.owner(game.ref(x, 10)) !== p) p.conquer(game.ref(x, 10));
    const capital = p.units(UnitType.Capital)[0];
    expect(capital.level()).toBe(1);
    const fort = p.buildUnit(UnitType.Fort, game.ref(55, 10), {});
    executeTicks(game, 25);
    const t = game.ref(56, 10);
    expect(game.isCutOff(t)).toBe(false);
    expect(game.config().isStructureOffline(fort)).toBe(true);
    expect(defenderNearSupply(game, t, p)).toBe(false);
    capital.increaseLevel(); // tier 2: the Fort comes online
    expect(defenderNearSupply(game, t, p)).toBe(true);
  });
});
