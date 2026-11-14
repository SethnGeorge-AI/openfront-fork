import {
  Difficulty,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { placeCapital } from "@openfront/engine/execution/CapitalPlacement";
import { ConstructionExecution } from "@openfront/engine/execution/ConstructionExecution";
import { NationStructureBehavior } from "@openfront/engine/execution/nation/NationStructureBehavior";
import { createGame, L } from "./core/pathfinding/_fixtures";

function setupNation(tier: number) {
  const size = 100;
  const game = createGame(
    { width: size, height: size, grid: new Array(size * size).fill(L) },
    { difficulty: Difficulty.Hard, capitals: true },
  );
  const nation = game.addPlayer(
    new PlayerInfo("nation", PlayerType.Nation, null, "nation_id"),
  );
  for (let x = 0; x < 60; x++)
    for (let y = 0; y < size; y++) nation.conquer(game.ref(x, y));
  placeCapital(game, nation, tier, game.ref(10, 50));
  nation.addGold(5_000_000n);
  const behavior = new NationStructureBehavior(
    new PseudoRandom(7),
    game,
    nation,
  );
  const spy = vi.spyOn(game, "addExecution");
  const built = () =>
    spy.mock.calls
      .map((c) => c[0])
      .filter((e) => e instanceof ConstructionExecution)
      .map((e) => e["constructionType"]);
  // The front: the nation's east edge.
  const front = Array.from({ length: 20 }, (_, i) => game.ref(59, 40 + i));
  return { behavior, built, front };
}

describe("Nations in the medieval theme", () => {
  test("build Stone Walls instead of a defense post once they can", () => {
    const { behavior, built, front } = setupNation(2);
    expect(behavior["buildDefensePostBehind"](front, 5, 30)).toBe(true);
    expect(built()).toEqual([UnitType.Walls]);
  });

  test("still build a defense post below tier 2", () => {
    const { behavior, built, front } = setupNation(1);
    expect(behavior["buildDefensePostBehind"](front, 5, 30)).toBe(true);
    expect(built()).toEqual([UnitType.DefensePost]);
  });
});
