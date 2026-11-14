import { plaguedOwners } from "../../src/client/render/gl/passes/TerritoryPass";
import { applyStateUpdate } from "../../src/client/view/PlayerStateUpdate";

describe("plague map tint", () => {
  test("a plagued update reaches the player state", () => {
    const state = { plagued: false } as any;
    applyStateUpdate(state, { plagued: true } as any);
    expect(state.plagued).toBe(true);
    applyStateUpdate(state, {} as any); // no field: unchanged
    expect(state.plagued).toBe(true);
    applyStateUpdate(state, { plagued: false } as any);
    expect(state.plagued).toBeUndefined(); // absent, as in replays
  });

  test("plaguedOwners marks exactly the plagued players' small ids", () => {
    const players = new Map<number, any>([
      [3, { plagued: true }],
      [5, { plagued: false }],
      [9, {}],
    ]);
    const mask = plaguedOwners(players, 16);
    expect([...mask]).toEqual([
      0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
  });
});
