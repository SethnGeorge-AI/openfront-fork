import { TileRef } from "@openfront/engine-api/game/GameMap";
import { MessageType, UnitType } from "@openfront/engine-api/game/GameTypes";
import { hospitalPlagueResistance } from "@openfront/engine-lib/configuration/CapitalTiers";
import {
  zInt,
  zPlayerRef,
  zRef,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Player } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

/** How long a Plague lasts, and how much of the target's troops it takes. */
export const PLAGUE_TICKS = 300;
export const PLAGUE_SHARE = 0.4;

/**
 * Plague (the medieval MIRV): launched at a player's land, it drains about
 * 40% of their troops over 30 seconds. No missile, no warheads, no land
 * taken, and Archer Towers can't stop it. One Plague per target at a time.
 */
export class PlagueExecution implements Execution {
  private mg: Game | undefined;
  private active = true;
  private target: Player | null = null;
  private perTick = 0;
  private ticksLeft = PLAGUE_TICKS;

  constructor(
    private from: Player,
    private dst: TileRef,
  ) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    const mg = this.mg!;
    if (this.target === null) {
      // Launch: same checks as building one (tier, gold, target, one at a time).
      if (this.from.canBuild(UnitType.MIRV, this.dst) === false) {
        this.active = false;
        return;
      }
      const owner = mg.owner(this.dst);
      if (!owner.isPlayer()) {
        this.active = false;
        return;
      }
      this.target = mg.player(owner.id());
      this.target.setPlagued(true);
      this.from.removeGold(mg.unitInfo(UnitType.MIRV).cost(mg, this.from));
      mg.recordMirvLaunch();
      this.perTick = Math.max(
        1,
        Math.floor((this.target.troops() * PLAGUE_SHARE) / PLAGUE_TICKS),
      );
      const alliance = this.from.allianceWith(this.target);
      if (alliance !== null) this.from.breakAlliance(alliance);
      mg.displayMessage(
        "events_display.plague_started",
        MessageType.MIRV_INBOUND,
        this.target.id(),
        undefined,
        { name: this.from.displayName() },
      );
      return;
    }
    // Allies (and teammates) are never plagued, including ones made mid-drain.
    if (
      !this.target.isAlive() ||
      this.ticksLeft <= 0 ||
      this.from.isFriendly(this.target)
    ) {
      this.end();
      return;
    }
    // Each working Hospital of the target cuts the loss (at most by half).
    const resistance = hospitalPlagueResistance(
      mg.config().workingHospitals(this.target),
    );
    const loss = Math.floor(this.perTick * (1 - resistance));
    this.target.removeTroops(Math.min(loss, this.target.troops()));
    this.ticksLeft--;
    if (this.ticksLeft === 0) this.end();
  }

  private end(): void {
    this.target?.setPlagued(false);
    if (this.target?.isAlive()) {
      this.mg!.displayMessage(
        "events_display.plague_ended",
        MessageType.MIRV_INBOUND,
        this.target.id(),
      );
    }
    this.active = false;
  }

  launcher(): Player {
    return this.from;
  }

  /** The tile it was aimed at (owned by the target at launch). */
  targetTile(): TileRef {
    return this.dst;
  }

  /** The player this Plague is draining, once launched. */
  plagueTarget(): Player | null {
    return this.active ? this.target : null;
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return PlagueExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      launcher: w.player(this.from),
      dst: this.dst,
      target: this.target === null ? null : w.player(this.target),
      perTick: this.perTick,
      ticksLeft: this.ticksLeft,
    });
  }

  restoreSnapshot(s: PlagueState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.from = r.player(s.launcher);
    this.dst = s.dst;
    this.target = s.target === null ? null : r.player(s.target);
    this.perTick = s.perTick;
    this.ticksLeft = s.ticksLeft;
    if (this.active && this.target !== null) this.target.setPlagued(true);
  }
}

/** Whether a Plague is draining `player` right now. */
export function isPlagueOn(game: Game, player: Player): boolean {
  return player.isPlagued();
}

const PlagueStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  launcher: zPlayerRef(),
  dst: zRef(),
  target: zPlayerRef().nullable(),
  perTick: zInt(),
  ticksLeft: zInt(),
});
type PlagueState = z.infer<typeof PlagueStateSchema>;

export const PlagueExecutionSnapshot = execSnapshotType({
  name: "Plague",
  version: 1,
  schema: PlagueStateSchema,
  cls: () => PlagueExecution,
});
