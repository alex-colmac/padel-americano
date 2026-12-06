/**
 * Americano round generator.
 *
 * Americano pairings do not depend on scores, so rounds already generated never change when a score
 * is edited. A future Mexicano format would instead build each round from the current leaderboard
 * (e.g. 1st+4th v 2nd+3rd) and would plug in alongside this as a different generator.
 *
 * Approach: a scored search rather than a fixed table, so it works for any 4–16 players.
 *  1. Sit-outs (hard rule): only players with the fewest sit-outs so far may sit out, so nobody sits
 *     out twice before everyone has sat out once. Among equals, those who sat out longest ago go first.
 *  2. Partners (highest weighted priority): each pairing is penalised by how far its partner count is
 *     above the least-used pairing. This produces "cycles": nobody partners someone again until every
 *     pair has partnered, nobody partners a third time until every pair has partnered twice, etc.
 *     Partnering the same person as in the previous round is effectively forbidden.
 *  3. Opponents: repeat opponents carry a smaller penalty, and an identical match (same two teams)
 *     a slightly larger one.
 *  With everybody playing every round, a look-ahead check makes sure the partners still unused in the
 *  current cycle can be completed exactly (otherwise a greedy choice can paint itself into a corner).
 *
 * Many random starting arrangements are each improved by swapping players; the cheapest wins. Ties are
 * broken by the random starting order, so each cycle comes out in a different order.
 */
import type { Id, Pair, PlannedRound } from './types';
import { shuffle, type Rng } from './random';

export interface ScheduleOptions {
  /** Total random restarts across all sit-out choices. */
  restarts?: number;
}

const PREV_PARTNER = 1e13;
const PARTNER_LEVEL = 1e5; // multiplied by 1000 per extra level above the least-used pairing
const SIT_RECENT = 2000;
const SAME_MATCH = 500;
const OPPONENT = 20;

export function matchesPerRound(players: number, courts: number): number {
  return Math.max(0, Math.min(courts, Math.floor(players / 4)));
}

interface Stats {
  n: number;
  partner: Int32Array; // n*n
  opp: Int32Array; // n*n
  prevPartner: Uint8Array; // n*n
  seenMatch: Set<string>;
  sitCount: Int32Array;
  sitLast: Int32Array; // round number (1-based) of last sit-out, 0 if never
  rounds: number;
}

function buildStats(playerIds: Id[], history: PlannedRound[]): Stats {
  const n = playerIds.length;
  const idx = new Map(playerIds.map((id, i) => [id, i]));
  const s: Stats = {
    n,
    partner: new Int32Array(n * n),
    opp: new Int32Array(n * n),
    prevPartner: new Uint8Array(n * n),
    seenMatch: new Set(),
    sitCount: new Int32Array(n),
    sitLast: new Int32Array(n),
    rounds: history.length,
  };
  const inc = (arr: Int32Array, a: number, b: number) => {
    arr[a * n + b]++;
    arr[b * n + a]++;
  };
  history.forEach((round, r) => {
    const isLast = r === history.length - 1;
    for (const m of round.matches) {
      const A = m.teamA.map((id) => idx.get(id));
      const B = m.teamB.map((id) => idx.get(id));
      if ([...A, ...B].some((x) => x === undefined)) continue;
      const [a, b] = A as number[];
      const [c, d] = B as number[];
      inc(s.partner, a, b);
      inc(s.partner, c, d);
      for (const x of [a, b]) for (const y of [c, d]) inc(s.opp, x, y);
      s.seenMatch.add(matchKey(a, b, c, d));
      if (isLast) {
        s.prevPartner[a * n + b] = s.prevPartner[b * n + a] = 1;
        s.prevPartner[c * n + d] = s.prevPartner[d * n + c] = 1;
      }
    }
    for (const id of round.sitOutIds) {
      const i = idx.get(id);
      if (i === undefined) continue;
      s.sitCount[i]++;
      s.sitLast[i] = r + 1;
    }
  });
  return s;
}

function matchKey(a: number, b: number, c: number, d: number): string {
  const t1 = a < b ? `${a}-${b}` : `${b}-${a}`;
  const t2 = c < d ? `${c}-${d}` : `${d}-${c}`;
  return t1 < t2 ? `${t1}|${t2}` : `${t2}|${t1}`;
}

/** Least-used partner count over all pairs of event players. */
function minPartnerCount(s: Stats): number {
  let min = Infinity;
  for (let a = 0; a < s.n; a++) for (let b = a + 1; b < s.n; b++) min = Math.min(min, s.partner[a * s.n + b]);
  return min === Infinity ? 0 : min;
}

function partnerCost(s: Stats, L: number, a: number, b: number): number {
  const k = a * s.n + b;
  let cost = s.prevPartner[k] ? PREV_PARTNER : 0;
  const level = s.partner[k] - L;
  if (level > 0) cost += PARTNER_LEVEL * 1000 ** (level - 1);
  return cost;
}

function arrangementCost(s: Stats, L: number, p: number[]): number {
  let cost = 0;
  const n = s.n;
  for (let j = 0; j < p.length; j += 4) {
    const a = p[j], b = p[j + 1], c = p[j + 2], d = p[j + 3];
    cost += partnerCost(s, L, a, b) + partnerCost(s, L, c, d);
    for (const x of [a, b]) for (const y of [c, d]) {
      const o = s.opp[x * n + y];
      cost += OPPONENT * o * o;
    }
    if (s.seenMatch.has(matchKey(a, b, c, d))) cost += SAME_MATCH;
  }
  return cost;
}

/** Random start, then swap any two players while that lowers the cost. */
function localSearch(s: Stats, L: number, players: number[], rng: Rng): { p: number[]; cost: number } {
  const p = shuffle(players, rng);
  let cost = arrangementCost(s, L, p);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        if ((i >> 1) === (j >> 1)) continue; // same team: swapping changes nothing
        [p[i], p[j]] = [p[j], p[i]];
        const c = arrangementCost(s, L, p);
        if (c < cost) {
          cost = c;
          improved = true;
        } else {
          [p[i], p[j]] = [p[j], p[i]];
        }
      }
    }
  }
  return { p, cost };
}

function canonicalKey(p: number[]): string {
  const ms: string[] = [];
  for (let j = 0; j < p.length; j += 4) ms.push(matchKey(p[j], p[j + 1], p[j + 2], p[j + 3]));
  return ms.sort().join(',');
}

/** Choose who sits out: fewest sit-outs first (hard rule), returning candidate sets to try. */
function sitOutCandidates(s: Stats, k: number, rng: Rng, limit: number): { set: number[]; cost: number }[] {
  if (k === 0) return [{ set: [], cost: 0 }];
  const order = shuffle([...Array(s.n).keys()], rng).sort((a, b) => s.sitCount[a] - s.sitCount[b]);
  const cutCount = s.sitCount[order[k - 1]];
  const mandatory = order.filter((i) => s.sitCount[i] < cutCount);
  const pool = order.filter((i) => s.sitCount[i] === cutCount);
  const need = k - mandatory.length;

  const sets: number[][] = [];
  const seen = new Set<string>();
  const total = binomial(pool.length, need);
  if (total <= limit) {
    for (const combo of combinations(pool, need)) sets.push(combo);
  } else {
    // Bias sampling towards those who sat out longest ago, but keep variety.
    for (let tries = 0; sets.length < limit && tries < limit * 20; tries++) {
      const pick = shuffle(pool, rng)
        .map((i) => ({ i, w: s.sitLast[i] + rng() * (s.rounds + 1) }))
        .sort((a, b) => a.w - b.w)
        .slice(0, need)
        .map((x) => x.i);
      const key = [...pick].sort((a, b) => a - b).join(',');
      if (!seen.has(key)) {
        seen.add(key);
        sets.push(pick);
      }
    }
  }
  return sets.map((rest) => {
    const set = [...mandatory, ...rest];
    const cost = set.reduce((acc, i) => acc + (SIT_RECENT * s.sitLast[i]) / (s.rounds + 1), 0);
    return { set, cost };
  });
}

function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

function* combinations<T>(arr: T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) {
    yield acc.slice();
    return;
  }
  for (let i = start; i <= arr.length - (k - acc.length); i++) {
    acc.push(arr[i]);
    yield* combinations(arr, k, i + 1, acc);
    acc.pop();
  }
}

/**
 * Can this graph (bitmask adjacency) be split exactly into perfect matchings?
 * Returns true if found or if the search budget runs out (give the benefit of the doubt).
 */
export function hasOneFactorisation(adj: number[], budget = 20000): boolean {
  const n = adj.length;
  const g = adj.slice();
  let nodes = 0;
  const OUT = Symbol('budget');

  const solve = (): boolean => {
    if (g.every((x) => x === 0)) return true;
    // Find a perfect matching of g, then recurse on what remains.
    const matched: number[] = [];
    const used = new Array(n).fill(false);
    const pickMatching = (): boolean => {
      if (++nodes > budget) throw OUT;
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        if (used[i]) continue;
        let opts = 0;
        for (let v = 0; v < n; v++) if (!used[v] && g[i] & (1 << v)) opts++;
        if (opts < best) {
          best = opts;
          u = i;
        }
      }
      if (u === -1) {
        // Perfect matching found: remove it and continue factorising.
        for (let i = 0; i < matched.length; i += 2) {
          const a = matched[i], b = matched[i + 1];
          g[a] &= ~(1 << b);
          g[b] &= ~(1 << a);
        }
        const ok = solve();
        for (let i = 0; i < matched.length; i += 2) {
          const a = matched[i], b = matched[i + 1];
          g[a] |= 1 << b;
          g[b] |= 1 << a;
        }
        return ok;
      }
      if (best === 0) return false;
      used[u] = true;
      for (let v = 0; v < n; v++) {
        if (used[v] || !(g[u] & (1 << v))) continue;
        used[v] = true;
        matched.push(u, v);
        if (pickMatching()) return true;
        matched.length -= 2;
        used[v] = false;
      }
      used[u] = false;
      return false;
    };
    return pickMatching();
  };

  try {
    return solve();
  } catch (e) {
    if (e === OUT) return true;
    throw e;
  }
}

/** After playing arrangement p, can the rest of the current partner cycle still be completed exactly? */
function cycleStillCompletable(s: Stats, L: number, p: number[]): boolean {
  const n = s.n;
  if (n > 30) return true;
  const adj = new Array(n).fill(0);
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      if (s.partner[a * n + b] === L) {
        adj[a] |= 1 << b;
        adj[b] |= 1 << a;
      }
  for (let j = 0; j < p.length; j += 2) {
    const a = p[j], b = p[j + 1];
    adj[a] &= ~(1 << b);
    adj[b] &= ~(1 << a);
  }
  const degrees = adj.map((x) => popcount(x));
  if (degrees.every((d) => d === 0)) return true;
  if (!degrees.every((d) => d === degrees[0])) return true; // not a clean cycle anyway
  return hasOneFactorisation(adj);
}

function popcount(x: number): number {
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

/**
 * Generate the next round from the event's history.
 * `history` is every round so far, in order, including any manual swaps.
 */
export function generateRound(
  playerIds: Id[],
  courts: number,
  history: PlannedRound[],
  rng: Rng,
  options: ScheduleOptions = {},
): PlannedRound {
  const n = playerIds.length;
  const m = matchesPerRound(n, courts);
  if (m === 0) throw new Error('Need at least 4 players and 1 court.');
  const s = buildStats(playerIds, history);
  const L = minPartnerCount(s);
  const k = n - 4 * m;

  const restarts = options.restarts ?? 300;
  const sitSets = sitOutCandidates(s, k, rng, 40);
  const perSet = Math.max(6, Math.ceil(restarts / sitSets.length));

  const candidates = new Map<string, { p: number[]; cost: number; sit: number[]; order: number }>();
  let order = 0;
  for (const { set, cost: sitCost } of sitSets) {
    const sitting = new Set(set);
    const playing = [...Array(n).keys()].filter((i) => !sitting.has(i));
    for (let r = 0; r < perSet; r++) {
      const { p, cost } = localSearch(s, L, playing, rng);
      const key = canonicalKey(p) + '#' + [...set].sort((a, b) => a - b).join(',');
      if (!candidates.has(key)) candidates.set(key, { p, cost: cost + sitCost, sit: set, order: order++ });
    }
  }

  const ranked = [...candidates.values()].sort((a, b) => a.cost - b.cost || a.order - b.order);
  let chosen = ranked[0];
  if (k === 0) {
    const found = ranked.slice(0, 40).find((c) => cycleStillCompletable(s, L, c.p));
    if (found) chosen = found;
  }

  const id = (i: number) => playerIds[i];
  const matches = [];
  for (let j = 0; j < chosen.p.length; j += 4) {
    const p = chosen.p;
    matches.push({
      court: j / 4 + 1,
      teamA: [id(p[j]), id(p[j + 1])] as Pair,
      teamB: [id(p[j + 2]), id(p[j + 3])] as Pair,
    });
  }
  const sitOrder = new Map(playerIds.map((pid, i) => [pid, i]));
  const sitOutIds = chosen.sit.map(id).sort((a, b) => sitOrder.get(a)! - sitOrder.get(b)!);
  return { matches, sitOutIds };
}

/** Generate several rounds ahead, each building on the last. */
export function generateRounds(
  playerIds: Id[],
  courts: number,
  history: PlannedRound[],
  count: number,
  rng: Rng,
  options?: ScheduleOptions,
): PlannedRound[] {
  const all = history.slice();
  const out: PlannedRound[] = [];
  for (let i = 0; i < count; i++) {
    const r = generateRound(playerIds, courts, all, rng, options);
    all.push(r);
    out.push(r);
  }
  return out;
}
