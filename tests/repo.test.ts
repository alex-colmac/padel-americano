import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { PadelDb, db, useDb } from '../src/db/db';
import * as repo from '../src/db/repo';
import { computeLeaderboard } from '../src/domain/leaderboard';
import { mulberry32 } from '../src/domain/random';

let n = 0;
beforeEach(() => useDb(new PadelDb(`test-${n++}`)));

async function setup(players = 8) {
  const ps = [];
  for (const name of 'ABCDEFGHIJKL'.slice(0, players)) ps.push(await repo.addPlayer(name));
  const ev = await repo.createEvent({
    name: 'Test', date: '2026-12-06', playerIds: ps.map((p) => p.id), courts: 2, pointsPerMatch: 24,
  });
  return { ps, ev };
}

describe('event lifecycle', () => {
  it('allows only one live event at a time', async () => {
    const { ps, ev } = await setup();
    await expect(
      repo.createEvent({ name: 'Two', date: '2026-12-06', playerIds: ps.map((p) => p.id), courts: 2, pointsPerMatch: 24 }),
    ).rejects.toThrow(/Finish/);
    await repo.finishEvent(ev.id);
    expect(await repo.getLiveEvent()).toBeUndefined();
  });

  it('generates rounds after existing ones and scores recalculate the leaderboard', async () => {
    const { ps, ev } = await setup();
    await repo.generateRounds(ev.id, 1, mulberry32(1));
    await repo.generateRounds(ev.id, 3, mulberry32(2));
    const rounds = await db.rounds.where('eventId').equals(ev.id).sortBy('index');
    expect(rounds.map((r) => r.index)).toEqual([1, 2, 3, 4]);
    const [m] = await db.matches.where('roundId').equals(rounds[0].id).toArray();
    await expect(repo.setScore(m.id, 15, 10)).rejects.toThrow(/add up to 24/);
    await repo.setScore(m.id, 15, 9);
    let rows = computeLeaderboard(ps, await db.matches.where('eventId').equals(ev.id).toArray());
    expect(rows[0].total).toBe(15);
    await repo.setScore(m.id, 10, 14);
    rows = computeLeaderboard(ps, await db.matches.where('eventId').equals(ev.id).toArray());
    expect(rows[0].total).toBe(14);
    await repo.clearScore(m.id);
    rows = computeLeaderboard(ps, await db.matches.where('eventId').equals(ev.id).toArray());
    expect(rows.every((r) => r.played === 0)).toBe(true);
  });

  it('swaps only before scores, and deletes only unscored last rounds', async () => {
    const { ev } = await setup(9);
    await repo.generateRounds(ev.id, 2, mulberry32(3));
    const [r1, r2] = await db.rounds.where('eventId').equals(ev.id).sortBy('index');
    const [m] = await db.matches.where('roundId').equals(r1.id).toArray();
    const sitter = r1.sitOutIds[0];
    await repo.swapPlayers(r1.id, m.teamA[0], sitter);
    const after = await db.rounds.get(r1.id);
    expect(after!.sitOutIds).toEqual([m.teamA[0]]);
    expect((await db.matches.get(m.id))!.teamA[0]).toBe(sitter);

    await repo.setScore(m.id, 20, 4);
    await expect(repo.swapPlayers(r1.id, m.teamA[0], m.teamB[0])).rejects.toThrow();
    await repo.deleteLastRound(ev.id);
    expect(await db.rounds.get(r2.id)).toBeUndefined();
    await expect(repo.deleteLastRound(ev.id)).rejects.toThrow();
  });

  it('deletes an event with its rounds and matches', async () => {
    const { ev } = await setup();
    await repo.generateRounds(ev.id, 2, mulberry32(1));
    await repo.deleteEvent(ev.id);
    expect(await db.rounds.count()).toBe(0);
    expect(await db.matches.count()).toBe(0);
  });
});
