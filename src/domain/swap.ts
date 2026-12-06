import type { Id, Pair, PlannedRound } from './types';

/**
 * Swap two players within a round. Either may be in a match or sitting out.
 * Returns a new round; the input is not modified.
 */
export function swapPlayers(round: PlannedRound, a: Id, b: Id): PlannedRound {
  if (a === b) return round;
  const swapId = (x: Id) => (x === a ? b : x === b ? a : x);
  return {
    matches: round.matches.map((m) => ({
      ...m,
      teamA: m.teamA.map(swapId) as Pair,
      teamB: m.teamB.map(swapId) as Pair,
    })),
    sitOutIds: round.sitOutIds.map(swapId),
  };
}
