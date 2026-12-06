import { expect, it } from 'vitest';
import { computeLeaderboard } from '../src/domain/leaderboard';
import { fixturesText, leaderboardText } from '../src/domain/share';

it('formats the leaderboard for WhatsApp', () => {
  const rows = computeLeaderboard(
    ['Ann', 'Bob', 'Cat', 'Dan', 'Eve'].map((n) => ({ id: n, name: n })),
    [{ teamA: ['Ann', 'Bob'], teamB: ['Cat', 'Dan'], scoreA: 15, scoreB: 9 }],
  );
  expect(leaderboardText({ name: 'Sunday Americano', date: '2026-12-06' }, rows)).toBe(
    [
      '🎾 *Sunday Americano* – 06/12/2026',
      '',
      '1=. Ann – 15.0 avg (15 pts)',
      '1=. Bob – 15.0 avg (15 pts)',
      '3=. Cat – 9.0 avg (9 pts)',
      '3=. Dan – 9.0 avg (9 pts)',
      '– Eve – no matches',
    ].join('\n'),
  );
});

it('formats fixtures', () => {
  const text = fixturesText(
    { name: 'Sunday' },
    3,
    [{ court: 2, teamA: ['E', 'F'], teamB: ['G', 'H'] }, { court: 1, teamA: ['A', 'B'], teamB: ['C', 'D'] }],
    ['I'],
    (id) => id,
  );
  expect(text).toBe('🎾 *Sunday* – Round 3\n\nCourt 1: A & B v C & D\nCourt 2: E & F v G & H\n\nSitting out: I');
});
