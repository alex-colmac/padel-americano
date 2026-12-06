import { db, newId } from './db';
import { generateRounds as planRounds } from '../domain/scheduler';
import { mulberry32, randomSeed, type Rng } from '../domain/random';
import { swapPlayers as swapInPlan } from '../domain/swap';
import { validateScore } from '../domain/scoring';
import { isScored, type Id, type Match, type PadelEvent, type PlannedRound, type Player, type Round } from '../domain/types';

// ---------- Players ----------

export async function addPlayer(name: string): Promise<Player> {
  const clean = name.trim();
  if (!clean) throw new Error('Enter a name.');
  const existing = await db.players.filter((p) => p.name.toLowerCase() === clean.toLowerCase()).first();
  if (existing) {
    if (existing.archived) await db.players.update(existing.id, { archived: false });
    return { ...existing, archived: false };
  }
  const p: Player = { id: newId(), name: clean, archived: false, createdAt: Date.now() };
  await db.players.add(p);
  return p;
}

export async function renamePlayer(id: Id, name: string) {
  const clean = name.trim();
  if (!clean) throw new Error('Enter a name.');
  const clash = await db.players.filter((p) => p.id !== id && p.name.toLowerCase() === clean.toLowerCase()).first();
  if (clash) throw new Error(`There is already a player called ${clash.name}.`);
  await db.players.update(id, { name: clean });
}

export const setArchived = (id: Id, archived: boolean) => db.players.update(id, { archived });

// ---------- Events ----------

export interface NewEvent {
  name: string;
  date: string;
  playerIds: Id[];
  courts: number;
  pointsPerMatch: number;
}

export async function getLiveEvent(): Promise<PadelEvent | undefined> {
  return db.events.where('status').equals('live').first();
}

export async function createEvent(input: NewEvent): Promise<PadelEvent> {
  if (input.playerIds.length < 4) throw new Error('Pick at least 4 players.');
  if (input.courts < 1) throw new Error('Need at least 1 court.');
  if (!Number.isInteger(input.pointsPerMatch) || input.pointsPerMatch < 1) throw new Error('Enter the points per match.');
  if (!input.name.trim()) throw new Error('Enter an event name.');
  return db.transaction('rw', db.events, async () => {
    if (await getLiveEvent()) throw new Error('Finish the live event before starting a new one.');
    const ev: PadelEvent = {
      id: newId(),
      ...input,
      name: input.name.trim(),
      format: 'americano',
      status: 'live',
      createdAt: Date.now(),
    };
    await db.events.add(ev);
    return ev;
  });
}

export const finishEvent = (id: Id) => db.events.update(id, { status: 'finished', finishedAt: Date.now() });
export const reopenEvent = async (id: Id) => {
  if (await getLiveEvent()) throw new Error('Finish the live event first.');
  await db.events.update(id, { status: 'live', finishedAt: undefined });
};

export async function deleteEvent(id: Id) {
  await db.transaction('rw', db.events, db.rounds, db.matches, async () => {
    await db.matches.where('eventId').equals(id).delete();
    await db.rounds.where('eventId').equals(id).delete();
    await db.events.delete(id);
  });
}

// ---------- Rounds ----------

export async function loadPlan(eventId: Id): Promise<PlannedRound[]> {
  const rounds = await db.rounds.where('eventId').equals(eventId).sortBy('index');
  const matches = await db.matches.where('eventId').equals(eventId).toArray();
  return rounds.map((r) => ({
    sitOutIds: r.sitOutIds,
    matches: matches.filter((m) => m.roundId === r.id).sort((a, b) => a.court - b.court),
  }));
}

/**
 * Generate and store `count` new rounds after the existing ones.
 * Rounds already generated are never changed: Americano pairings don't depend on scores.
 * (A Mexicano format would generate one round at a time from the leaderboard instead.)
 */
export async function generateRounds(eventId: Id, count = 1, rng: Rng = mulberry32(randomSeed())) {
  await db.transaction('rw', db.events, db.rounds, db.matches, async () => {
    const ev = await db.events.get(eventId);
    if (!ev) throw new Error('Event not found.');
    if (ev.status !== 'live') throw new Error('This event is finished.');
    const history = await loadPlan(eventId);
    const planned = planRounds(ev.playerIds, ev.courts, history, count, rng);
    let index = history.length;
    for (const pr of planned) {
      index++;
      const round: Round = { id: newId(), eventId, index, sitOutIds: pr.sitOutIds };
      await db.rounds.add(round);
      await db.matches.bulkAdd(
        pr.matches.map<Match>((m) => ({
          id: newId(),
          eventId,
          roundId: round.id,
          roundIndex: index,
          court: m.court,
          teamA: m.teamA,
          teamB: m.teamB,
          scoreA: null,
          scoreB: null,
        })),
      );
    }
  });
}

async function roundHasScores(roundId: Id) {
  return (await db.matches.where('roundId').equals(roundId).toArray()).some(isScored);
}

/** Delete the last round, only if none of its matches has a score. */
export async function deleteLastRound(eventId: Id) {
  await db.transaction('rw', db.rounds, db.matches, async () => {
    const rounds = await db.rounds.where('eventId').equals(eventId).sortBy('index');
    const last = rounds.at(-1);
    if (!last) return;
    if (await roundHasScores(last.id)) throw new Error('This round already has scores, so it can’t be deleted.');
    await db.matches.where('roundId').equals(last.id).delete();
    await db.rounds.delete(last.id);
  });
}

/** Swap two players in a round (either may be sitting out). Only before any score is entered. */
export async function swapPlayers(roundId: Id, a: Id, b: Id) {
  await db.transaction('rw', db.rounds, db.matches, async () => {
    const round = await db.rounds.get(roundId);
    if (!round) return;
    const matches = await db.matches.where('roundId').equals(roundId).toArray();
    if (matches.some(isScored)) throw new Error('Clear this round’s scores before swapping players.');
    const swapped = swapInPlan({ matches, sitOutIds: round.sitOutIds }, a, b);
    await db.rounds.update(roundId, { sitOutIds: swapped.sitOutIds });
    for (let i = 0; i < matches.length; i++) {
      await db.matches.update(matches[i].id, { teamA: swapped.matches[i].teamA, teamB: swapped.matches[i].teamB });
    }
  });
}

// ---------- Scores ----------

export async function setScore(matchId: Id, scoreA: number, scoreB: number) {
  const m = await db.matches.get(matchId);
  if (!m) throw new Error('Match not found.');
  const ev = await db.events.get(m.eventId);
  if (!ev) throw new Error('Event not found.');
  const check = validateScore(scoreA, scoreB, ev.pointsPerMatch);
  if (!check.ok) throw new Error(check.error);
  await db.matches.update(matchId, { scoreA, scoreB });
}

export const clearScore = (matchId: Id) => db.matches.update(matchId, { scoreA: null, scoreB: null });
