import { describe, expect, it } from 'vitest';
import { computeLeaderboard, fmtAverage, fmtDiff } from '../src/domain/leaderboard';
import type { Pair } from '../src/domain/types';

const players = (ids: string) => ids.split('').map((id) => ({ id, name: id }));
const m = (a: string, b: string, scoreA: number | null, scoreB: number | null) => ({
  teamA: a.split('') as Pair,
  teamB: b.split('') as Pair,
  scoreA,
  scoreB,
});
const summary = (rows: ReturnType<typeof computeLeaderboard>) =>
  Object.fromEntries(rows.map((r) => [r.playerId, r.rankLabel]));

describe('8 players, 2 courts, 24 points', () => {
  const matches = [
    m('AB', 'CD', 15, 9),
    m('EF', 'GH', 13, 11),
    m('AC', 'EG', 10, 14),
    m('BD', 'FH', 16, 8),
  ];
  const rows = computeLeaderboard(players('ABCDEFGH'), matches);
  const row = (id: string) => rows.find((r) => r.playerId === id)!;

  it('ranks players with shared ranks for exact ties', () => {
    expect(summary(rows)).toEqual({
      B: '1', E: '2', A: '3=', D: '3=', G: '3=', F: '6', C: '7=', H: '7=',
    });
    expect(rows.map((r) => r.playerId).slice(0, 2)).toEqual(['B', 'E']);
  });

  it('calculates averages, difference per match and wins', () => {
    expect(row('B')).toMatchObject({ played: 2, total: 31, average: 15.5, wins: 2 });
    expect(row('E')).toMatchObject({ total: 27, average: 13.5 });
    for (const id of 'ADG') expect(row(id)).toMatchObject({ average: 12.5, diffPerMatch: 1, total: 25 });
    expect(row('F').average).toBe(10.5);
    expect(row('C')).toMatchObject({ average: 9.5, diffPerMatch: -5 });
    expect(row('H')).toMatchObject({ average: 9.5, diffPerMatch: -5 });
    expect(row('A').wins).toBe(1);
    expect(row('H').wins).toBe(0);
  });
});

describe('10 players, 2 courts, 21 points', () => {
  const base = () => [
    m('AB', 'CD', 14, 7),
    m('EF', 'GH', 12, 9),
    m('AC', 'EI', 10, 11),
    m('BJ', 'DF', 15, 6),
  ];

  it('ranks by average, then difference per match, then total points', () => {
    const rows = computeLeaderboard(players('ABCDEFGHIJ'), base());
    expect(rows.map((r) => r.rankLabel + r.playerId)).toEqual([
      '1J', '2B', '3A', '4E', '5I', '6F', '7=G', '7=H', '9C', '10D',
    ]);
    const row = (id: string) => rows.find((r) => r.playerId === id)!;
    expect(row('J').average).toBe(15);
    expect(row('B').average).toBe(14.5);
    expect(row('A').average).toBe(12);
    expect(row('E').average).toBe(11.5);
    expect(row('I').average).toBe(11);
    // F, G and H all average 9.0 and −3 per match; F is ahead on total points.
    for (const id of 'FGH') expect(row(id)).toMatchObject({ average: 9, diffPerMatch: -3 });
    expect(row('F').total).toBe(18);
    expect(row('C').average).toBe(8.5);
    expect(row('D').average).toBe(6.5);
  });

  it('recalculates after editing R1 court 1 to 13-8: A and E level', () => {
    const matches = base();
    matches[0] = m('AB', 'CD', 13, 8);
    const rows = computeLeaderboard(players('ABCDEFGHIJ'), matches);
    const row = (id: string) => rows.find((r) => r.playerId === id)!;
    expect(row('A')).toMatchObject({ average: 11.5, diffPerMatch: 2, total: 23 });
    expect(row('E')).toMatchObject({ average: 11.5, diffPerMatch: 2, total: 23 });
    expect(row('A').rankLabel).toBe(row('E').rankLabel);
    // Only J (15.0) and B (14.0) are ahead, so the shared rank is 3= (the brief said 4=; see README).
    expect(row('A').rankLabel).toBe('3=');
    expect(row('I').rankLabel).toBe('5');
  });

  it('clearing a score removes it from the leaderboard', () => {
    const matches = base();
    matches[3] = m('BJ', 'DF', null, null);
    const rows = computeLeaderboard(players('ABCDEFGHIJ'), matches);
    const j = rows.find((r) => r.playerId === 'J')!;
    expect(j.played).toBe(0);
    expect(rows.at(-1)!.playerId).toBe('J');
  });
});

describe('edge cases', () => {
  it('before any matches, everyone shows "–" without errors', () => {
    const rows = computeLeaderboard(players('ABCDEFGH'), []);
    expect(rows).toHaveLength(8);
    for (const r of rows) {
      expect(fmtAverage(r.average)).toBe('–');
      expect(fmtDiff(r.diffPerMatch)).toBe('–');
      expect(r.rankLabel).toBe('–');
    }
  });

  it('players with no matches sit at the bottom', () => {
    const rows = computeLeaderboard(players('ABCDE'), [m('AB', 'CD', 5, 16)]);
    expect(rows.at(-1)!.playerId).toBe('E');
    expect(rows.at(-1)!.rankLabel).toBe('–');
  });

  it('a draw gives each player their points and no win', () => {
    const rows = computeLeaderboard(players('ABCD'), [m('AB', 'CD', 12, 12)]);
    for (const r of rows) expect(r).toMatchObject({ total: 12, wins: 0, draws: 1, rankLabel: '1=' });
  });
});
