import { PlayerInfo, PlayerType } from "@openfront/engine-api/game/GameTypes";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { Game } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { roundTrip } from "./util/Snapshot";
import { executeTicks } from "./util/utils";

async function twoPlayers() {
  const game = await setup("plains", {});
  const a = new PlayerInfo("a", PlayerType.Human, null, "a");
  const b = new PlayerInfo("b", PlayerType.Human, null, "b");
  game.addPlayer(a);
  game.addPlayer(b);
  game.addExecution(
    new SpawnExecution("game_id", a, game.ref(20, 20)),
    new SpawnExecution("game_id", b, game.ref(60, 60)),
  );
  executeTicks(game, 3);
  const pa = game.player("a");
  const tile = [...pa.tiles()][0];
  return { game, pa, pb: game.player("b"), tile };
}

const updates = (g: Game) => g.drainPackedTileUpdates().length;

describe("cut-off tile bit", () => {
  test("set keeps owner and records one update only on change", async () => {
    const { game, pa, tile } = await twoPlayers();
    game.drainPackedTileUpdates();
    game.setCutOff(tile, true);
    expect(game.isCutOff(tile)).toBe(true);
    expect(game.owner(tile)).toBe(pa);
    expect(updates(game)).toBe(2);
    game.setCutOff(tile, true);
    expect(updates(game)).toBe(0);
  });

  test("conquest clears the cut-off bit", async () => {
    const { game, pb, tile } = await twoPlayers();
    game.setCutOff(tile, true);
    pb.conquer(tile);
    expect(game.isCutOff(tile)).toBe(false);
  });

  test("relinquish clears the cut-off bit", async () => {
    const { game, tile } = await twoPlayers();
    game.setCutOff(tile, true);
    (game as unknown as { relinquish(t: number): void }).relinquish(tile);
    expect(game.isCutOff(tile)).toBe(false);
  });

  test("snapshot round trip keeps the bit", async () => {
    const { game, tile } = await twoPlayers();
    game.setCutOff(tile, true);
    const { restored } = await roundTrip(game, "plains");
    expect(restored.isCutOff(tile)).toBe(true);
  });
});
