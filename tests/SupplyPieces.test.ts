import { PlayerExecution } from "@openfront/engine/execution/PlayerExecution";
import { Game } from "@openfront/engine/game/Game";
import {
  createScriptedRunner,
  scriptedGameStart,
  stepScripted,
} from "./util/ScriptedGame";

// The per-piece supply pass skips flooding the largest piece of land. It must
// give exactly what the full flood gives: play the same game both ways and
// compare every tick's hash and the cut-off bits.

const TICKS = 1500;
const CHECK_EVERY = 50;

type Proto = { updateSupplyByPiece: (...args: unknown[]) => boolean };
const proto = PlayerExecution.prototype as unknown as Proto;

function hash(game: Game): number {
  return (game as unknown as { hash(): number }).hash();
}

function cutOffState(game: Game): string {
  const tiles: number[] = [];
  for (let t = 0; t < game.width() * game.height(); t++) {
    if (game.isCutOff(t)) tiles.push(t);
  }
  const counts = game
    .allPlayers()
    .map((p) => `${p.id()}:${p.cutOffTiles()}`)
    .join(",");
  return `${counts}|${tiles.join(",")}`;
}

async function play(): Promise<{ hashes: number[]; cut: string[] }> {
  const runner = await createScriptedRunner("world", scriptedGameStart());
  const hashes: number[] = [];
  const cut: string[] = [];
  while (runner.game.ticks() < TICKS) {
    stepScripted(runner);
    hashes.push(hash(runner.game));
    if (runner.game.ticks() % CHECK_EVERY === 0) {
      cut.push(cutOffState(runner.game));
    }
  }
  return { hashes, cut };
}

test("per-piece supply pass matches the full flood", async () => {
  const fullOnly = vi
    .spyOn(proto, "updateSupplyByPiece")
    .mockReturnValue(false);
  const full = await play();
  fullOnly.mockRestore();

  const byPiece = vi.spyOn(proto, "updateSupplyByPiece");
  const fast = await play();
  // The fast pass ran, and settled passes that had land cut off.
  const settled = byPiece.mock.results.filter((r) => r.value === true).length;
  byPiece.mockRestore();
  expect(settled).toBeGreaterThan(100);
  expect(full.cut.some((c) => c.split("|")[1] !== "")).toBe(true);

  for (let i = 0; i < full.hashes.length; i++) {
    if (fast.hashes[i] !== full.hashes[i]) {
      throw new Error(`hash diverged at tick ${i + 1}`);
    }
  }
  expect(fast.cut).toEqual(full.cut);
}, 300_000);
