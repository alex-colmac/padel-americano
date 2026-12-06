import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Id, Match, PadelEvent, Player, Round } from '../domain/types';

export function usePlayers(): Player[] | undefined {
  return useLiveQuery(() => db.players.toArray(), []);
}

export interface EventData {
  event: PadelEvent;
  rounds: Round[];
  matches: Match[];
  nameOf: (id: Id) => string;
  eventPlayers: { id: Id; name: string }[];
}

/** undefined while loading, null if not found. */
export function useEventData(eventId: Id | undefined): EventData | null | undefined {
  return useLiveQuery(async () => {
    if (!eventId) return null;
    const event = await db.events.get(eventId);
    if (!event) return null;
    const [rounds, matches, players] = await Promise.all([
      db.rounds.where('eventId').equals(eventId).sortBy('index'),
      db.matches.where('eventId').equals(eventId).toArray(),
      db.players.bulkGet(event.playerIds),
    ]);
    const names = new Map(players.filter(Boolean).map((p) => [p!.id, p!.name]));
    const nameOf = (id: Id) => names.get(id) ?? 'Unknown';
    matches.sort((a, b) => a.roundIndex - b.roundIndex || a.court - b.court);
    return { event, rounds, matches, nameOf, eventPlayers: event.playerIds.map((id) => ({ id, name: nameOf(id) })) };
  }, [eventId]);
}
