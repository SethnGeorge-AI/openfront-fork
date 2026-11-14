import { PlayerType, UnitType } from "@openfront/engine-api/game/GameTypes";

export function gameAtTier(tier: number, capitals = true) {
  const player = {
    type: () => PlayerType.Human,
    units: (t: UnitType) =>
      t === UnitType.Capital && tier > 0 ? [{ level: () => tier }] : [],
  };
  const tiers: Partial<Record<UnitType, number>> = {
    [UnitType.City]: 1,
    [UnitType.Factory]: 1,
    [UnitType.Port]: 2,
    [UnitType.Walls]: 2,
    [UnitType.Fort]: 2,
    [UnitType.AtomBomb]: 3,
    [UnitType.MIRV]: 5,
  };
  return {
    myPlayer: () => player,
    config: () => ({
      isUnitDisabled: () => false,
      requiredTierFor: (type: UnitType) => (capitals ? (tiers[type] ?? 0) : 0),
    }),
  } as any;
}
