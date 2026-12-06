import { isScored, type Id, type Match } from './types';

export interface LeaderboardRow {
  playerId: Id;
  name: string;
  played: number;
  total: number;
  /** Sum of (own points − opponent points) over matches played. */
  diff: number;
  wins: number;
  draws: number;
  /** null when no matches played (shown as "–"). */
  average: number | null;
  diffPerMatch: number | null;
  /** Competition rank (1, 2, 3, 3, 5…); null when no matches played. */
  rank: number | null;
  tied: boolean;
  /** "1", "3=", or "–". */
  rankLabel: string;
}

/**
 * Compare two players for ranking. Negative means `a` ranks higher.
 * Uses cross-multiplication so averages are compared exactly (no floating point ties going wrong).
 * Order: average points per match, then average difference per match, then total points.
 */
function compare(a: LeaderboardRow, b: LeaderboardRow): number {
  if (a.played === 0 || b.played === 0) return (a.played === 0 ? 1 : 0) - (b.played === 0 ? 1 : 0);
  const avg = b.total * a.played - a.total * b.played;
  if (avg !== 0) return avg;
  const diff = b.diff * a.played - a.diff * b.played;
  if (diff !== 0) return diff;
  return b.total - a.total;
}

/**
 * The leaderboard is always derived from stored match results, never kept as running totals,
 * so editing or clearing any score automatically recalculates everything.
 */
export function computeLeaderboard(
  players: { id: Id; name: string }[],
  matches: Pick<Match, 'teamA' | 'teamB' | 'scoreA' | 'scoreB'>[],
): LeaderboardRow[] {
  const rows = new Map<Id, LeaderboardRow>();
  for (const p of players) {
    rows.set(p.id, {
      playerId: p.id, name: p.name, played: 0, total: 0, diff: 0, wins: 0, draws: 0,
      average: null, diffPerMatch: null, rank: null, tied: false, rankLabel: '–',
    });
  }

  for (const m of matches) {
    if (!isScored(m)) continue;
    const sides: [Id[], number, number][] = [
      [m.teamA, m.scoreA!, m.scoreB!],
      [m.teamB, m.scoreB!, m.scoreA!],
    ];
    for (const [team, own, opp] of sides) {
      for (const id of team) {
        const r = rows.get(id);
        if (!r) continue;
        r.played += 1;
        r.total += own;
        r.diff += own - opp;
        if (own > opp) r.wins += 1;
        else if (own === opp) r.draws += 1;
      }
    }
  }

  const list = [...rows.values()];
  for (const r of list) {
    if (r.played > 0) {
      r.average = r.total / r.played;
      r.diffPerMatch = r.diff / r.played;
    }
  }

  list.sort((a, b) => compare(a, b) || a.name.localeCompare(b.name, 'en-GB'));

  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.played === 0) continue;
    const prev = list[i - 1];
    r.rank = prev && prev.played > 0 && compare(prev, r) === 0 ? prev.rank : i + 1;
  }
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.rank === null) continue;
    r.tied = list.some((o, j) => j !== i && o.rank === r.rank);
    r.rankLabel = `${r.rank}${r.tied ? '=' : ''}`;
  }
  return list;
}

/** Display helpers ("–" for players with no matches). */
export const fmtAverage = (v: number | null) => (v === null ? '–' : v.toFixed(1));
export const fmtDiff = (v: number | null) =>
  v === null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;
