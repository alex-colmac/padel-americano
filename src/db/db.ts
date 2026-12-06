import Dexie, { type Table } from 'dexie';
import type { Match, PadelEvent, Player, Round } from '../domain/types';

export class PadelDb extends Dexie {
  players!: Table<Player, string>;
  events!: Table<PadelEvent, string>;
  rounds!: Table<Round, string>;
  matches!: Table<Match, string>;

  constructor(name = 'padel-americano') {
    super(name);
    this.version(1).stores({
      players: 'id, name, archived',
      events: 'id, status, date, createdAt',
      rounds: 'id, eventId, [eventId+index]',
      matches: 'id, eventId, roundId',
    });
  }
}

export let db = new PadelDb();

/** For tests: use a fresh database. */
export function useDb(next: PadelDb) {
  db = next;
}

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Ask the browser not to evict our data (helps on Android; iOS protects home-screen apps). */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* not supported */
  }
}
