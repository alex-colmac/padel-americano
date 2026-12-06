export type Id = string;

export interface Player {
  id: Id;
  name: string;
  archived: boolean;
  createdAt: number;
}

/** Only 'americano' for v1. Mexicano / fixed pairs / mixed can be added as further formats. */
export type EventFormat = 'americano';

export interface PadelEvent {
  id: Id;
  name: string;
  /** ISO date, YYYY-MM-DD. Displayed as DD/MM/YYYY. */
  date: string;
  playerIds: Id[];
  courts: number;
  pointsPerMatch: number;
  format: EventFormat;
  status: 'live' | 'finished';
  createdAt: number;
  finishedAt?: number;
}

export interface Round {
  id: Id;
  eventId: Id;
  /** 1-based round number. */
  index: number;
  sitOutIds: Id[];
}

export type Pair = [Id, Id];

export interface Match {
  id: Id;
  eventId: Id;
  roundId: Id;
  roundIndex: number;
  court: number;
  teamA: Pair;
  teamB: Pair;
  scoreA: number | null;
  scoreB: number | null;
}

/** A round as the scheduler sees it: who partnered, who opposed, who sat out. */
export interface PlannedMatch {
  court: number;
  teamA: Pair;
  teamB: Pair;
}

export interface PlannedRound {
  matches: PlannedMatch[];
  sitOutIds: Id[];
}

export const isScored = (m: Pick<Match, 'scoreA' | 'scoreB'>): boolean =>
  m.scoreA !== null && m.scoreB !== null;
