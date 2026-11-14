# Supply and encirclement — design

## Intent

Fighting today is "pick a neighbour, pick a troop %, click": the only
positional factors are terrain, Walls/Defense Posts and empire size. The user
wants fighting and buildings to be more strategic. This is the first of three
projects (then commander abilities/morale, then troop types). It makes the
*shape* of territory matter: keep your land connected to supply, cut the
enemy's off, and place buildings where they hold a front.

## Goals

- Land not connected (through its owner's own territory) to a **supply
  source** is **cut off**: it is easier to conquer, and its owner slowly
  loses troops while it stays cut off.
- Land near a supply source defends a little better than far frontier land.
- A new **Fort** building (supply source) gives players a reason to place
  buildings on fronts.
- Both sides can **see** cut-off land on the map.
- AI nations exploit and avoid cut-offs.

## Non-goals

- Commander abilities, morale, troop types (later projects).
- Per-tile or per-region troop pools; troops stay one number per player.
- Changing terrain, Walls, Defense Post, large-territory or traitor rules.

## Anti-goals

- Every encirclement becoming a 30-second wait (hence the instant annex stays).
- A stray one-tile strip costing noticeable troops.
- Supply and annexation disagreeing about what is "connected".
- Desync: everything deterministic, snapshotted, identical on all clients.

## Decided (user)

- Approach: supply + encirclement, built first; abilities and troop types are
  separate later projects.
- Cut-off land **drains slowly** (not instant collapse).
- **Keep today's instant annex** of fully enclosed pockets
  (`PlayerExecution.removeClusters`) unchanged.
- Supply sources: **capital, Cities, new Fort**.
- Near-source defence bonus, cut-off weakness, drain, instant rescue on
  reconnect or building a source, hatch overlay, AI support — as played back
  and confirmed.
- Implementation: **approach 1** (below).

## Approaches considered

1. **Extend the existing cluster pass (picked).** `PlayerExecution` already
   splits each player's land into connected clusters every 20 ticks (and when
   tiles changed). A cluster containing a supply source is supplied; the rest
   are cut off. Near-free, deterministic, and uses the same connectivity as
   annexation. Cost: up to ~2 s lag when a cut-off starts or ends.
2. Separate supply flood fill on every border change. Instant, but much more
   CPU on big maps and a second connectivity definition that can drift from
   annexation.
3. Radius-only supply (land within N tiles of a source). Cheap but cutting a
   corridor does nothing — defeats the purpose. Rejected.

## Behaviour

**Supply sources:** the player's Capital, every City, every Fort — active and
finished (not under construction), and not offline by capital tier
(`isStructureOffline`). With capitals off, City and Fort still count.

**Supplied / cut off:** after the cluster pass (and after annexation removed
what it removes), each remaining cluster of the player is supplied if it
contains a supply source's tile, else cut off. A player with **no** supply
source at all (e.g. early spawn with no capital when capitals are off, or
all Cities lost) — builder's call below; default: treat the **largest
cluster** as supplied so a player is never 100% cut off just for having no
buildings.

**Fighting (in `attackLogic`):** new `AttackLogicInput` fields
`defenderCutOff?: boolean` and `defenderNearSupply?: boolean`.
- Cut-off tile: attacker troop loss ×0.5, tile cost (speed) ×0.5 (≈2× faster).
- Near-supply tile (within **20 tiles** of a supply source, via
  `hasUnitNearby`, like Walls): defence magnitude ×1.15 and tile cost ×1.15.
- Stacks multiplicatively with Walls/Post/terrain. Cut-off wins over
  near-supply (a cut-off tile is never also "near supply" — a source would
  make it supplied).
- Terra nullius / bots: no change for unowned land; bot defenders get the
  same rules (they rarely have sources → largest-cluster default applies).

**Drain:** every second (10 ticks), owner loses
`floor(troops × 0.015 × cutOffTiles / totalTiles)`. A third of the empire cut
off ≈ 0.5%/s ≈ 15% over 30 s; a 1% strip is negligible. Stops the moment the
next pass sees the land reconnected or a source built in it.

**Rescue:** reconnecting via conquest, or a Fort/City finishing inside the
cut-off cluster, makes it supplied at the next cluster pass. A new Fort or
City completing should mark tiles changed so the pass runs promptly.

**Fort:** new `UnitType.Fort`, appended at the end of the enum and
`PACKED_UNIT_TYPES` (same path as Capital/Walls/Hospital). Passive structure,
capital tier **2**, cost `min(125k, (n+1)×25k)` (like Walls), buildable on
own land. Pixel art: small wooden stockade, owner colour on the flag; new
atlas column; build menu entry; text in `en.json` ("Fort": "Supplies nearby
land. Land cut off from a capital, City or Fort is easier to take and drains
troops.").

**Map:** cut-off tiles render with a faint diagonal hatch over the owner
colour, visible to everyone. Data path: the engine sends per-player
cut-off state to the client (builder picks the cheapest form — e.g. a
per-tile bit/layer update, or the cluster bounds + a flag); render in
`TerritoryPass` like the plague tint.

**AI nations:**
- Attack: prefer targets/fronts where the enemy has cut-off land, and narrow
  corridors that would cut a cluster off.
- Structure: build Forts on long fronts / in clusters far from their
  capital and Cities; rebuild supply in cut-off land when affordable.

## Constraints

- Engine determinism, DetMath, seeded PRNG; engine changes need tests
  (`tests/util/Setup.ts` real games, not mocks).
- Snapshot/restore must reproduce supply state (either recompute on restore
  or snapshot it); the full-game snapshot test must stay green.
- Unit types append-only; internal names unchanged.
- Only `en.json` for text; keys sorted; medieval wording (MedievalText test).
- Performance: no new per-tick full-map passes.

## Settled after builder check (Claude's calls)

- **Recompute trigger:** the cluster pass only reruns when tiles changed.
  Add a per-player `supplyDirty` flag (not `lastTileChange`, which feeds
  other logic), set when a supply source finishes building, is destroyed or
  captured, or flips offline/online by capital tier; the pass also runs when
  it is set. So rescue by building a Fort takes effect next pass, not never.
- **Staleness:** up to one pass (~2 s) of stale supply state is accepted
  (the user picked approach 1 knowing this). No per-tick recompute.
- **Engine store:** a game-level per-tile cut-off bit (`Uint8Array` sized to
  the map), written by each player's pass for that player's tiles and
  cleared when a tile changes owner. O(1) lookup in `attackLogicInput`.
  Not snapshotted: recomputed for every player on restore.
- **Connectivity:** reuse `calculateClusters` output exactly as annexation
  sees it (same pinch handling); no second definition.
- **Tiers:** Fort is tier 2; tier-1 players are supplied by the capital and
  Cities. Offline sources (`isStructureOffline`) don't supply; bots are never
  offline.
- **Cut-off wins:** if a tile is cut off, `defenderNearSupply` is false even
  when a source in another cluster is within 20 tiles. Tested explicitly.
- **No-source fallback:** only when the player has **zero** active sources is
  the largest cluster treated as supplied. A player with sources only in a
  small cluster has the rest cut off — intended (their supply really is
  there). With capitals on, the capital always exists and relocates, so this
  only matters with capitals off.

## Left to the builder

- Exact numbers (×0.5, ×1.15, 20 tiles, 1.5%/s) — tune within reason.
- How cut-off state reaches the client and how the hatch is drawn.
- The no-source fallback detail.
- AI heuristics' exact form.
- Order of work.
