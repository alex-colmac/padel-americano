import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { formatDate } from '../domain/dates';
import { computeLeaderboard } from '../domain/leaderboard';
import { TopBar } from '../ui/common';
import { IconChevron } from '../ui/icons';

export default function History() {
  const events = useLiveQuery(async () => {
    const evs = await db.events.where('status').equals('finished').toArray();
    evs.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const players = new Map((await db.players.toArray()).map((p) => [p.id, p.name]));
    return Promise.all(
      evs.map(async (ev) => {
        const matches = await db.matches.where('eventId').equals(ev.id).toArray();
        const rows = computeLeaderboard(ev.playerIds.map((id) => ({ id, name: players.get(id) ?? 'Unknown' })), matches);
        const winners = rows.filter((r) => r.rank === 1).map((r) => r.name);
        return { ev, winners };
      }),
    );
  }, []);

  return (
    <>
      <TopBar title="Past events" back="/" />
      <main className="page">
        <div className="list">
          {events?.length === 0 && <div className="empty">No finished events yet.</div>}
          {events?.map(({ ev, winners }) => (
            <Link key={ev.id} to={`/event/${ev.id}`} className="list-item">
              <span className="grow">
                <strong>{ev.name}</strong>
                <br />
                <span className="muted small">
                  {formatDate(ev.date)} · {ev.playerIds.length} players
                  {winners.length > 0 && <> · 🏆 {winners.join(' & ')}</>}
                </span>
              </span>
              <span className="chev"><IconChevron /></span>
            </Link>
          ))}
        </div>
      </main>
    </>
  );
}
