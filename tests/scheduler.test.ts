import { describe, expect, it } from 'vitest';
import { generateRound, generateRounds, hasOneFactorisation, matchesPerRound } from '../src/domain/scheduler';
import { mulberry32 } from '../src/domain/random';
import { swapPlayers } from '../src/domain/swap';
import type { PlannedRound } from '../src/domain/types';

const ids = (n: number) => 'ABCDEFGHIJKLMNOP'.slice(0, n).split('');
const key = (a: string, b: string) => (a < b ? a + b : b + a);

function partnerCounts(players: string[], rounds: PlannedRound[]) {
  const counts = new Map<string, number>();
  for (let i = 0; i < players.length; i++)
    for (let j = i + 1; j < players.length; j++) counts.set(key(players[i], players[j]), 0);
  for (const r of rounds)
    for (const m of r.matches)
      for (const t of [m.teamA, m.teamB]) counts.set(key(t[0], t[1]), counts.get(key(t[0], t[1]))! + 1);
  return counts;
}

function checkRoundShape(players: string[], courts: number, r: PlannedRound) {
  const m = matchesPerRound(players.length, courts);
  expect(r.matches).toHaveLength(m);
  const placed = [...r.matches.flatMap((x) => [...x.teamA, ...x.teamB]), ...r.sitOutIds];
  expect(placed.sort()).toEqual([...players].sort());
  expect(r.matches.map((x) => x.court)).toEqual([...Array(m).keys()].map((i) => i + 1));
}

function noConsecutivePartners(rounds: PlannedRound[]) {
  for (let i = 1; i < rounds.length; i++) {
    const prev = new Set(rounds[i - 1].matches.flatMap((m) => [m.teamA, m.teamB]).map(([a, b]) => key(a, b)));
    for (const m of rounds[i].matches)
      for (const [a, b] of [m.teamA, m.teamB]) expect(prev.has(key(a, b)), `round ${i + 1} ${a}${b}`).toBe(false);
  }
}

describe('matches per round', () => {
  it('is min(courts, floor(players / 4))', () => {
    expect(matchesPerRound(8, 2)).toBe(2);
    expect(matchesPerRound(10, 2)).toBe(2);
    expect(matchesPerRound(11, 3)).toBe(2);
    expect(matchesPerRound(12, 2)).toBe(2);
    expect(matchesPerRound(16, 4)).toBe(4);
  });
});

describe('8 players, 2 courts', () => {
  const players = ids(8);
  for (const seed of [1, 2, 3, 42, 2026]) {
    it(`7 rounds: every pair partners exactly once (seed ${seed})`, () => {
      const rounds = generateRounds(players, 2, [], 7, mulberry32(seed));
      rounds.forEach((r) => checkRoundShape(players, 2, r));
      for (const c of partnerCounts(players, rounds).values()) expect(c).toBe(1);
    });

    it(`14 rounds: every pair partners exactly twice, never consecutively (seed ${seed})`, () => {
      const rounds = generateRounds(players, 2, [], 14, mulberry32(seed));
      for (const c of partnerCounts(players, rounds).values()) expect(c).toBe(2);
      noConsecutivePartners(rounds);
    });
  }

  it('second cycle is not a replay of the first', () => {
    const rounds = generateRounds(players, 2, [], 14, mulberry32(7));
    const sig = (r: PlannedRound) =>
      r.matches.flatMap((m) => [m.teamA, m.teamB]).map(([a, b]) => key(a, b)).sort().join();
    const first = rounds.slice(0, 7).map(sig).join('|');
    const second = rounds.slice(7).map(sig).join('|');
    expect(second).not.toBe(first);
  });
});

describe('perfect cycles for other multiples of 4', () => {
  for (const [n, courts] of [[4, 1], [12, 3], [16, 4]] as const) {
    it(`${n} players on ${courts} courts: each pair once per cycle`, () => {
      const players = ids(n);
      const rounds = generateRounds(players, courts, [], (n - 1) * 2, mulberry32(n));
      for (const c of partnerCounts(players, rounds.slice(0, n - 1)).values()) expect(c).toBe(1);
      for (const c of partnerCounts(players, rounds).values()) expect(c).toBe(2);
      noConsecutivePartners(rounds);
    });
  }
});

describe('10 players: sit-outs', () => {
  it('R3 sit-outs come from A to F after I, J then G, H sat out', () => {
    const history: PlannedRound[] = [
      { matches: [{ court: 1, teamA: ['A', 'B'], teamB: ['C', 'D'] }, { court: 2, teamA: ['E', 'F'], teamB: ['G', 'H'] }], sitOutIds: ['I', 'J'] },
      { matches: [{ court: 1, teamA: ['A', 'C'], teamB: ['E', 'I'] }, { court: 2, teamA: ['B', 'J'], teamB: ['D', 'F'] }], sitOutIds: ['G', 'H'] },
    ];
    for (let seed = 1; seed <= 20; seed++) {
      const r3 = generateRound(ids(10), 2, history, mulberry32(seed));
      expect(r3.sitOutIds).toHaveLength(2);
      for (const id of r3.sitOutIds) expect('ABCDEF').toContain(id);
    }
  });
});

describe('fair sit-outs and minimal repeat partners', () => {
  for (const n of [8, 9, 10, 11, 12]) {
    for (const courts of [2, 3]) {
      it(`${n} players, ${courts} courts`, () => {
        const players = ids(n);
        const m = matchesPerRound(n, courts);
        const perRound = 4 * m;
        const pairs = (n * (n - 1)) / 2;
        // Enough rounds for roughly three partner cycles.
        const total = Math.ceil((3 * pairs) / (2 * m));
        const rng = mulberry32(n * 10 + courts);
        const rounds: PlannedRound[] = [];
        const sits = new Map(players.map((p) => [p, 0]));
        for (let i = 0; i < total; i++) {
          const r = generateRound(players, courts, rounds, rng);
          checkRoundShape(players, courts, r);
          rounds.push(r);
          for (const p of r.sitOutIds) sits.set(p, sits.get(p)! + 1);
          // Fair sit-outs: nobody sits out twice before everyone has sat out once.
          const v = [...sits.values()];
          expect(Math.max(...v) - Math.min(...v)).toBeLessThanOrEqual(1);
          // Partner counts never get more than one cycle apart.
          const c = [...partnerCounts(players, rounds).values()];
          expect(Math.max(...c) - Math.min(...c), `after round ${i + 1}`).toBeLessThanOrEqual(perRound === n ? 1 : 2);
        }
        noConsecutivePartners(rounds);
        // Over the whole event the spread of partner counts stays tight.
        const c = [...partnerCounts(players, rounds).values()];
        expect(Math.max(...c) - Math.min(...c)).toBeLessThanOrEqual(2);
      });
    }
  }
});

describe('swaps', () => {
  it('swaps a playing player with someone sitting out', () => {
    const r: PlannedRound = { matches: [{ court: 1, teamA: ['A', 'B'], teamB: ['C', 'D'] }], sitOutIds: ['E'] };
    const s = swapPlayers(r, 'B', 'E');
    expect(s.matches[0].teamA).toEqual(['A', 'E']);
    expect(s.sitOutIds).toEqual(['B']);
    expect(r.matches[0].teamA).toEqual(['A', 'B']);
  });

  it('swaps between courts', () => {
    const r: PlannedRound = {
      matches: [{ court: 1, teamA: ['A', 'B'], teamB: ['C', 'D'] }, { court: 2, teamA: ['E', 'F'], teamB: ['G', 'H'] }],
      sitOutIds: [],
    };
    const s = swapPlayers(r, 'D', 'E');
    expect(s.matches[0].teamB).toEqual(['C', 'E']);
    expect(s.matches[1].teamA).toEqual(['D', 'F']);
  });
});

describe('one-factorisation check', () => {
  it('rejects a 2-regular graph made of odd cycles (triangle + 5-cycle)', () => {
    const adj = new Array(8).fill(0);
    const link = (a: number, b: number) => { adj[a] |= 1 << b; adj[b] |= 1 << a; };
    link(0, 1); link(1, 2); link(2, 0);
    link(3, 4); link(4, 5); link(5, 6); link(6, 7); link(7, 3);
    expect(hasOneFactorisation(adj)).toBe(false);
  });
});

describe('performance', () => {
  it('generates a round for 16 players on 4 courts quickly', () => {
    const players = ids(16);
    const history = generateRounds(players, 4, [], 10, mulberry32(1));
    const t = performance.now();
    generateRound(players, 4, history, mulberry32(2));
    expect(performance.now() - t).toBeLessThan(500);
  });
});
