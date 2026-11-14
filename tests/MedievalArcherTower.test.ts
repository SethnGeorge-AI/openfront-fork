import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { GameConfig } from "@openfront/engine-api/Schemas";
import { EngineConfig } from "@openfront/engine/configuration/EngineConfig";
import { SAMLauncherExecution } from "@openfront/engine/execution/SAMLauncherExecution";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { setup } from "./util/Setup";
import { executeTicks } from "./util/utils";

async function towerAndBoats() {
  const game = await setup("plains", { instantBuild: true });
  const infos = ["p", "e", "a"].map(
    (id) => new PlayerInfo(id, PlayerType.Human, null, id),
  );
  for (const i of infos) game.addPlayer(i);
  game.addExecution(
    new SpawnExecution("game_id", infos[0], game.ref(20, 20)),
    new SpawnExecution("game_id", infos[1], game.ref(80, 80)),
    new SpawnExecution("game_id", infos[2], game.ref(80, 20)),
  );
  executeTicks(game, 60);
  const p = game.player("p");
  const tower = p.buildUnit(UnitType.SAMLauncher, game.ref(20, 20), {});
  game.addExecution(new SAMLauncherExecution(p, null, tower));
  return { game, p, e: game.player("e"), a: game.player("a"), tower };
}

function shellsBy(
  game: Awaited<ReturnType<typeof towerAndBoats>>["game"],
  owner: unknown,
) {
  return game.units(UnitType.Shell).filter((s) => s.owner() === owner);
}

describe("Archer Tower (SAM launcher)", () => {
  test("range is 24 + 6 per level, up to 60", () => {
    const config = new EngineConfig({} as GameConfig, false);
    expect(config.samRange(1)).toBe(30);
    expect(config.samRange(5)).toBe(54);
    expect(config.samRange(10)).toBe(60);
  });

  test("shoots arrows at an enemy boat in range", async () => {
    const { game, p, e } = await towerAndBoats();
    e.buildUnit(UnitType.TransportShip, game.ref(25, 25), { troops: 100 });
    let shot = false;
    for (let i = 0; i < 101 && !shot; i++) {
      game.executeNextTick();
      shot = shellsBy(game, p).length > 0;
    }
    expect(shot).toBe(true);
  });

  test("leaves an allied boat alone", async () => {
    const { game, p, a } = await towerAndBoats();
    p.createAllianceRequest(a)?.accept();
    a.buildUnit(UnitType.TransportShip, game.ref(25, 25), { troops: 100 });
    for (let i = 0; i < 101; i++) game.executeNextTick();
    expect(shellsBy(game, p)).toHaveLength(0);
  });
});
