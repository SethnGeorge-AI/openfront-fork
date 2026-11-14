import type { UnitType } from "@openfront/engine-api/game/GameTypes";
import type { PlayerLike } from "@openfront/engine-api/game/ReadViews";
import { capitalTier } from "@openfront/engine-lib/configuration/CapitalTiers";

/** True when the local player's capital tier is below what `type` requires. */
export function isTierLocked(
  game: {
    myPlayer(): PlayerLike | null;
    config(): { requiredTierFor(type: UnitType, p: PlayerLike): number };
  },
  type: UnitType,
): boolean {
  const me = game.myPlayer();
  if (!me) return false;
  return game.config().requiredTierFor(type, me) > capitalTier(me);
}
