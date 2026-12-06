import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db } from '../db/db';
import * as repo from '../db/repo';
import { formatDate, todayIso } from '../domain/dates';
import { matchesPerRound } from '../domain/scheduler';
import { Stepper, TopBar, useAction } from '../ui/common';
import { IconCheck } from '../ui/icons';
import { usePlayers } from '../ui/hooks';

const POINT_PRESETS = [16, 21, 24, 32];

export default function NewEvent() {
  const nav = useNavigate();
  const act = useAction();
  const players = usePlayers();
  const live = useLiveQuery(() => db.events.where('status').equals('live').first(), []);
  const [date, setDate] = useState(todayIso());
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const [courts, setCourts] = useState(2);
  const [points, setPoints] = useState(24);
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState(false);

  const roster = useMemo(
    () => (players ?? []).filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name, 'en-GB')),
    [players],
  );
  const n = selected.length;
  const perRound = matchesPerRound(n, courts);
  const sitting = n - perRound * 4;

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const addNew = async (e: React.FormEvent) => {
    e.preventDefault();
    let created: { id: string } | undefined;
    if (await act(async () => { created = await repo.addPlayer(newName); })) {
      setSelected((s) => (created && !s.includes(created.id) ? [...s, created.id] : s));
      setNewName('');
    }
  };

  const start = async () => {
    setBusy(true);
    let id = '';
    const ok = await act(async () => {
      const ev = await repo.createEvent({
        name: name.trim() || `Americano ${formatDate(date)}`,
        date,
        playerIds: selected,
        courts,
        pointsPerMatch: points,
      });
      id = ev.id;
      await repo.generateRounds(ev.id, 1);
    });
    setBusy(false);
    if (ok) nav(`/event/${id}`, { replace: true });
  };

  if (live) {
    return (
      <>
        <TopBar title="New event" back="/" />
        <main className="page stack">
          <div className="note">“{live.name}” is still live. Finish it from its leaderboard before starting a new event.</div>
          <Link className="btn primary block" to={`/event/${live.id}`}>Go to live event</Link>
        </main>
      </>
    );
  }

  return (
    <>
      <TopBar title="New event" back="/" />
      <main className="page stack">
        <label className="field">
          Event name
          <input className="input" placeholder={`Americano ${formatDate(date)}`} value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="sentences" />
        </label>
        <label className="field">
          Date <span className="muted small" style={{ fontWeight: 500 }}>{formatDate(date)}</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value || todayIso())} />
        </label>

        <div className="row">
          <div className="grow"><strong>Courts</strong></div>
          <Stepper label="courts" value={courts} min={1} max={4} onChange={setCourts} />
        </div>

        <div>
          <strong>Points per match</strong>
          <div className="chips" style={{ marginTop: 8 }}>
            {POINT_PRESETS.map((p) => (
              <button key={p} type="button" className={`chip ${!custom && points === p ? 'on' : ''}`} onClick={() => { setCustom(false); setPoints(p); }}>{p}</button>
            ))}
            <button type="button" className={`chip ${custom ? 'on' : ''}`} onClick={() => setCustom(true)}>Other</button>
          </div>
          {custom && (
            <input
              className="input" style={{ marginTop: 8 }} inputMode="numeric" pattern="[0-9]*" placeholder="e.g. 20"
              value={points || ''} onChange={(e) => setPoints(parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)}
            />
          )}
        </div>

        <div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>Players ({n})</strong>
            {roster.length > 0 && (
              <button type="button" className="btn sm" onClick={() => setSelected(n === roster.length ? [] : roster.map((p) => p.id))}>
                {n === roster.length ? 'Clear' : 'Select all'}
              </button>
            )}
          </div>
          <form onSubmit={addNew} className="row" style={{ marginTop: 8 }}>
            <input className="input grow" placeholder="Add a new player" value={newName} onChange={(e) => setNewName(e.target.value)} autoCapitalize="words" enterKeyHint="done" />
            <button className="btn" disabled={!newName.trim()}>Add</button>
          </form>
          <div className="list" style={{ marginTop: 10 }}>
            {roster.length === 0 && <div className="empty">Add players above. They’re saved for future events.</div>}
            {roster.map((p) => {
              const on = selected.includes(p.id);
              return (
                <button key={p.id} type="button" className="list-item" onClick={() => toggle(p.id)} aria-pressed={on}>
                  <span className={`check ${on ? 'on' : ''}`}>{on && <IconCheck />}</span>
                  <span className="grow" style={{ fontWeight: 600 }}>{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="note">
          {n < 4
            ? `Pick at least 4 players (${4 - n} more).`
            : `${perRound} match${perRound === 1 ? '' : 'es'} per round on ${perRound} court${perRound === 1 ? '' : 's'}. ${
                sitting === 0 ? 'Nobody sits out.' : `${sitting} sit${sitting === 1 ? 's' : ''} out each round.`
              }${perRound < courts ? ` Only ${perRound} court${perRound === 1 ? '' : 's'} needed.` : ''}`}
        </div>
        <button className="btn primary block" disabled={n < 4 || points < 1 || busy} onClick={start}>
          Start event and generate round 1
        </button>
      </main>
    </>
  );
}
