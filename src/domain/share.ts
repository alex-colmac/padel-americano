import { formatDate } from './dates';
import { fmtAverage, type LeaderboardRow } from './leaderboard';
import type { Id, PlannedMatch } from './types';

/** WhatsApp-friendly leaderboard text (*bold* works in WhatsApp). */
export function leaderboardText(
  event: { name: string; date: string },
  rows: LeaderboardRow[],
): string {
  const lines = [`🎾 *${event.name}* – ${formatDate(event.date)}`, ''];
  for (const r of rows) {
    const rank = r.rankLabel === '–' ? '–' : `${r.rankLabel}.`;
    const stats = r.played === 0 ? 'no matches' : `${fmtAverage(r.average)} avg (${r.total} pts)`;
    lines.push(`${rank} ${r.name} – ${stats}`);
  }
  return lines.join('\n');
}

/** Fixtures for one round as text. */
export function fixturesText(
  event: { name: string },
  roundIndex: number,
  matches: Pick<PlannedMatch, 'court' | 'teamA' | 'teamB'>[],
  sitOutIds: Id[],
  nameOf: (id: Id) => string,
): string {
  const lines = [`🎾 *${event.name}* – Round ${roundIndex}`, ''];
  for (const m of [...matches].sort((a, b) => a.court - b.court)) {
    lines.push(
      `Court ${m.court}: ${m.teamA.map(nameOf).join(' & ')} v ${m.teamB.map(nameOf).join(' & ')}`,
    );
  }
  if (sitOutIds.length) lines.push('', `Sitting out: ${sitOutIds.map(nameOf).join(', ')}`);
  return lines.join('\n');
}
