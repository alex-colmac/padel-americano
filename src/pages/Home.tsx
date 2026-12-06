import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { formatDate } from '../domain/dates';
import { isScored } from '../domain/types';
import { TopBar } from '../ui/common';
import { IconChevron } from '../ui/icons';

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export default function Home() {
  const live = useLiveQuery(async () => {
    const ev = await db.events.where('status').equals('live').first();
    if (!ev) return null;
    const matches = await db.matches.where('eventId').equals(ev.id).toArray();
    const rounds = await db.rounds.where('eventId').equals(ev.id).count();
    return { ev, rounds, scored: matches.filter(isScored).length, total: matches.length };
  }, []);
  const counts = useLiveQuery(async () => ({
    finished: await db.events.where('status').equals('finished').count(),
    players: await db.players.filter((p) => !p.archived).count(),
  }), []);

  return (
    <>
      <TopBar title="Padel Americano" />
      <main className="page stack">
        {live === undefined ? null : live ? (
          <section className="hero">
            <span className="badge">Live</span>
            <h2 style={{ marginTop: 10 }}>{live.ev.name}</h2>
            <div className="meta">
              {formatDate(live.ev.date)} · {live.ev.playerIds.length} players · {live.rounds} round{live.rounds === 1 ? '' : 's'} · {live.scored}/{live.total} scored
            </div>
            <Link to={`/event/${live.ev.id}`} className="btn accent block">Continue event</Link>
          </section>
        ) : (
          <section className="hero">
            <h2>Ready to play?</h2>
            <div className="meta">Set up players, courts and points, then generate the first round.</div>
            <Link to="/new" className="btn accent block">Start new event</Link>
          </section>
        )}

        <nav className="list">
          <Link to="/history" className="list-item">
            <span className="grow"><strong>Past events</strong><br /><span className="muted small">{counts?.finished ?? 0} finished</span></span>
            <span className="chev"><IconChevron /></span>
          </Link>
          <Link to="/players" className="list-item">
            <span className="grow"><strong>Players</strong><br /><span className="muted small">{counts?.players ?? 0} in roster</span></span>
            <span className="chev"><IconChevron /></span>
          </Link>
        </nav>

        {isIos() && !isStandalone() && (
          <div className="note">
            <strong>Add to Home Screen</strong> to use this like an app. In Safari, tap the Share button, then “Add to Home Screen”. It also stops iOS clearing your saved events.
          </div>
        )}
        <p className="muted small" style={{ textAlign: 'center' }}>All data is stored on this device only.</p>
      </main>
    </>
  );
}
