import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { UnitLike } from "@openfront/engine-api/game/ReadViews";
import type { Config } from "./Config";

// Supply and encirclement: docs/superpowers/specs/2026-11-14-supply-encirclement-design.md
export const SUPPLY_TYPES: readonly UnitType[] = [
  UnitType.Capital,
  UnitType.City,
  UnitType.Fort,
];
export const SUPPLY_NEAR_RANGE = 20;
export const CUT_OFF_LOSS_MULT = 0.5;
export const CUT_OFF_COST_MULT = 0.5;
export const NEAR_SUPPLY_MULT = 1.15;
export const SUPPLY_DRAIN_RATE = 0.015;
export const SUPPLY_DRAIN_INTERVAL = 10;

export function isSupplySource(unit: UnitLike, config: Config): boolean {
  return (
    SUPPLY_TYPES.includes(unit.type()) &&
    unit.isActive() &&
    !unit.isUnderConstruction() &&
    !config.isStructureOffline(unit)
  );
}
