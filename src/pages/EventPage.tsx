import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import * as repo from '../db/repo';
import { formatDate } from '../domain/dates';
import { computeLeaderboard, fmtAverage, fmtDiff } from '../domain/leaderboard';
import { otherScore, validateScore } from '../domain/scoring';
import { fixturesText, leaderboardText } from '../domain/share';
import { isScored, type Id, type Match, type Round } from '../domain/types';
import { Sheet, Stepper, TopBar, useAction, useToast } from '../ui/common';
import { IconCourt, IconLeft, IconList, IconRight, IconShare, IconSwap, IconTrophy, IconX } from '../ui/icons';
import { useEventData, type EventData } from '../ui/hooks';
import { leaderboardImage, shareFile, shareText } from '../ui/share';

type Tab = 'round' | 'rounds' | 'table';

export default function EventPage() {
  const { id } = useParams();
  const data = useEventData(id);
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'round';
  const nav = useNavigate();

  if (data === undefined) return <TopBar title="Loading…" back="/" />;
  if (data === null) {
    return (
      <>
        <TopBar title="Event not found" back="/" />
        <main className="page"><div className="empty">This event no longer exists.</div></main>
      </>
    );
  }

  const go = (t: Tab, round?: number) => {
    const p = new URLSearchParams();
    p.set('tab', t);
    if (round) p.set('r', String(round));
    setParams(p, { replace: true });
    window.scrollTo(0, 0);
  };
  const readOnly = data.event.status !== 'live';

  return (
    <>
      <TopBar
        title={data.event.name}
        sub={`${formatDate(data.event.date)} · ${data.event.pointsPerMatch} pts${readOnly ? ' · Finished' : ''}`}
        back={readOnly ? '/history' : '/'}
      />
      <main className="page with-tabs">
        {tab === 'round' && <RoundView data={data} readOnly={readOnly} roundParam={Number(params.get('r')) || undefined} go={go} onLeave={(to) => nav(to, { replace: true })} />}
        {tab === 'rounds' && <RoundsList data={data} go={go} />}
        {tab === 'table' && <LeaderboardView data={data} readOnly={readOnly} onLeave={(to) => nav(to, { replace: true })} />}
      </main>
      <nav className="tabs">
        <div className="tabs-inner">
          <button className={`tab ${tab === 'round' ? 'on' : ''}`} onClick={() => go('round')}><IconCourt />{readOnly ? 'Round' : 'Current round'}</button>
          <button className={`tab ${tab === 'rounds' ? 'on' : ''}`} onClick={() => go('rounds')}><IconList />All rounds</button>
          <button className={`tab ${tab === 'table' ? 'on' : ''}`} onClick={() => go('table')}><IconTrophy />Leaderboard</button>
        </div>
      </nav>
    </>
  );
}

/** The first round with an unscored match, otherwise the last round. */
function currentRoundIndex(rounds: Round[], matches: Match[]): number {
  for (const r of rounds) if (matches.some((m) => m.roundId === r.id && !isScored(m))) return r.index;
  return rounds.at(-1)?.index ?? 0;
}

// ---------------- Current round ----------------

function RoundView({ data, readOnly, roundParam, go, onLeave }: { data: EventData; readOnly: boolean; roundParam?: number; go: (t: Tab, r?: number) => void; onLeave: (to: string) => void }) {
  const { event, rounds, matches, nameOf } = data;
  const act = useAction();
  const toast = useToast();
  const [swapMode, setSwapMode] = useState(false);
  const [picked, setPicked] = useState<Id | null>(null);
  const [showMany, setShowMany] = useState(false);
  const [busy, setBusy] = useState(false);

  const current = currentRoundIndex(rounds, matches);
  const index = roundParam && rounds.some((r) => r.index === roundParam) ? roundParam : current;
  const round = rounds.find((r) => r.index === index);
  const roundMatches = round ? matches.filter((m) => m.roundId === round.id) : [];
  const scoredCount = roundMatches.filter(isScored).length;
  const isLast = index === rounds.at(-1)?.index;
  const canSwap = !readOnly && scoredCount === 0;

  useEffect(() => {
    setSwapMode(false);
    setPicked(null);
  }, [index]);

  const generate = async (count: number) => {
    setBusy(true);
    const before = rounds.length;
    const ok = await act(() => repo.generateRounds(event.id, count));
    setBusy(false);
    if (!ok) return;
    if (count === 1) go('round', before + 1);
    else toast(`Generated rounds ${before + 1}–${before + count}`);
  };

  const pick = async (pid: Id) => {
    if (!swapMode || !round) return;
    if (!picked) return setPicked(pid);
    if (picked === pid) return setPicked(null);
    const a = picked;
    setPicked(null);
    await act(() => repo.swapPlayers(round.id, a, pid), `Swapped ${nameOf(a)} and ${nameOf(pid)}`);
  };

  const Name = ({ pid }: { pid: Id }) =>
    swapMode ? (
      <button type="button" className={`pname pickable ${picked === pid ? 'picked' : ''}`} onClick={() => pick(pid)}>{nameOf(pid)}</button>
    ) : (
      <span className="pname">{nameOf(pid)}</span>
    );

  const nothingScored = !matches.some(isScored);
  const cancelButton = !readOnly && nothingScored && (
    <button className="btn sm danger block" onClick={async () => {
      if (!confirm(`Cancel “${event.name}”? It will be deleted and won’t appear in past events.`)) return;
      if (await act(() => repo.deleteEvent(event.id), 'Event cancelled')) onLeave('/');
    }}>Cancel event</button>
  );

  if (!round) {
    return (
      <div className="stack">
        <div className="empty">No rounds yet.</div>
        {!readOnly && <button className="btn primary block" disabled={busy} onClick={() => generate(1)}>Generate round 1</button>}
        {cancelButton}
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="round-nav">
        <button className="icon-btn" aria-label="Previous round" disabled={index <= 1} onClick={() => go('round', index - 1)}><IconLeft /></button>
        <h2>
          Round {index}
          <span className="status">
            {scoredCount}/{roundMatches.length} scored{index === current && !readOnly ? ' · current' : ''}
          </span>
        </h2>
        <button className="icon-btn" aria-label="Next round" disabled={isLast} onClick={() => go('round', index + 1)}><IconRight /></button>
      </div>

      {swapMode && (
        <div className="note">
          {picked ? <>Now tap who to swap with <strong>{nameOf(picked)}</strong>.</> : 'Tap a player, then tap who to swap them with (including anyone sitting out).'}
        </div>
      )}

      {roundMatches.map((m) => (
        <MatchCard key={m.id} match={m} points={event.pointsPerMatch} readOnly={readOnly || swapMode} Name={Name} />
      ))}

      {round.sitOutIds.length > 0 && (
        <div className="card">
          <div className="muted small" style={{ fontWeight: 700, marginBottom: 8 }}>SITTING OUT</div>
          <div className="sitout">{round.sitOutIds.map((pid) => <Name key={pid} pid={pid} />)}</div>
        </div>
      )}

      {!readOnly && (
        <>
          {isLast && (
            <button className={`btn block ${scoredCount === roundMatches.length ? 'primary' : ''}`} disabled={busy} onClick={() => generate(1)}>
              Generate next round
            </button>
          )}
          {!isLast && index === current && scoredCount === roundMatches.length && (
            <button className="btn primary block" onClick={() => go('round', index + 1)}>Go to round {index + 1}</button>
          )}
          <div className="btn-row">
            <button className="btn sm" onClick={async () => {
              const r = await shareText(fixturesText(event, index, roundMatches, round.sitOutIds, nameOf));
              if (r === 'copied') toast('Fixtures copied');
            }}>
              <IconShare /> Share fixtures
            </button>
            {canSwap && (
              <button className="btn sm" onClick={() => { setSwapMode((s) => !s); setPicked(null); }}>
                <IconSwap /> {swapMode ? 'Done swapping' : 'Swap players'}
              </button>
            )}
          </div>
          <div className="btn-row">
            {isLast && <button className="btn sm" disabled={busy} onClick={() => setShowMany(true)}>Generate several…</button>}
            {isLast && scoredCount === 0 && (
              <button className="btn sm danger" onClick={async () => {
                if (!confirm(`Delete round ${index}? You can generate it again.`)) return;
                if (await act(() => repo.deleteLastRound(event.id), `Round ${index} deleted`)) go('round', index - 1 || undefined);
              }}>Delete round</button>
            )}
          </div>
          {cancelButton}
        </>
      )}
      {showMany && <GenerateMany onClose={() => setShowMany(false)} onGenerate={(n) => { setShowMany(false); generate(n); }} />}
    </div>
  );
}

function GenerateMany({ onClose, onGenerate }: { onClose: () => void; onGenerate: (n: number) => void }) {
  const [n, setN] = useState(3);
  return (
    <Sheet title="Generate several rounds" onClose={onClose}>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>Plan ahead. Unplayed rounds can be deleted later, last round first.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Stepper label="rounds" value={n} min={2} max={15} onChange={setN} />
        </div>
        <button className="btn primary block" onClick={() => onGenerate(n)}>Generate {n} rounds</button>
        <button className="btn block" onClick={onClose}>Cancel</button>
      </div>
    </Sheet>
  );
}

function MatchCard({ match, points, readOnly, Name }: { match: Match; points: number; readOnly: boolean; Name: (p: { pid: Id }) => React.ReactElement }) {
  const act = useAction();
  const toast = useToast();
  const str = (v: number | null) => (v === null ? '' : String(v));
  const [a, setA] = useState(str(match.scoreA));
  const [b, setB] = useState(str(match.scoreB));
  const editing = useRef(false);

  useEffect(() => {
    if (editing.current) return;
    setA(str(match.scoreA));
    setB(str(match.scoreB));
  }, [match.scoreA, match.scoreB]);

  const scored = isScored(match);
  const winA = scored && match.scoreA! > match.scoreB!;
  const winB = scored && match.scoreB! > match.scoreA!;

  const change = (side: 'a' | 'b', raw: string) => {
    editing.current = true;
    const digits = raw.replace(/\D/g, '').slice(0, 3);
    const [setMine, setOther] = side === 'a' ? [setA, setB] : [setB, setA];
    setMine(digits);
    if (digits === '') return setOther('');
    const other = otherScore(parseInt(digits, 10), points);
    setOther(other === null ? '' : String(other));
  };

  const commit = () => {
    // Wait a tick so moving focus between the two boxes doesn't commit half-way.
    setTimeout(async () => {
      const active = document.activeElement;
      if (active && active.getAttribute('data-match') === match.id) return;
      editing.current = false;
      if (a === '' && b === '') {
        setA(str(match.scoreA));
        setB(str(match.scoreB));
        return;
      }
      const sa = parseInt(a, 10);
      const sb = parseInt(b, 10);
      const check = validateScore(sa, sb, points);
      if (!check.ok || Number.isNaN(sa) || Number.isNaN(sb)) {
        toast(`Scores must add up to ${points}, e.g. ${Math.ceil(points / 2) + 3}–${Math.floor(points / 2) - 3}.`, true);
        setA(str(match.scoreA));
        setB(str(match.scoreB));
        return;
      }
      if (sa !== match.scoreA || sb !== match.scoreB) await act(() => repo.setScore(match.id, sa, sb));
    }, 0);
  };

  const input = (side: 'a' | 'b', value: string, win: boolean, label: string) =>
    readOnly ? (
      <span className={`score-static ${win ? 'winner' : ''}`}>{value === '' ? '–' : value}</span>
    ) : (
      <input
        className={`score-input ${win ? 'winner' : ''}`}
        inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" aria-label={label}
        data-match={match.id} value={value} placeholder="–"
        onFocus={(e) => e.target.select()}
        onChange={(e) => change(side, e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      />
    );

  return (
    <div className="card court">
      <div className="court-head">
        <span>Court {match.court} {scored && <span className="done">· Done</span>}</span>
        {!readOnly && scored && (
          <button className="icon-btn" aria-label="Clear score" onClick={() => {
            if (confirm('Clear this score?')) act(() => repo.clearScore(match.id), 'Score cleared');
          }}><IconX /></button>
        )}
      </div>
      <div className="team-row">
        <div className="names">{match.teamA.map((p) => <Name key={p} pid={p} />)}</div>
        {input('a', a, winA, `Court ${match.court} first team score`)}
      </div>
      <div className="vs">v</div>
      <div className="team-row">
        <div className="names">{match.teamB.map((p) => <Name key={p} pid={p} />)}</div>
        {input('b', b, winB, `Court ${match.court} second team score`)}
      </div>
    </div>
  );
}

// ---------------- All rounds ----------------

function RoundsList({ data, go }: { data: EventData; go: (t: Tab, r?: number) => void }) {
  const { rounds, matches, nameOf } = data;
  if (rounds.length === 0) return <div className="empty">No rounds yet.</div>;
  return (
    <div className="stack">
      <p className="muted small" style={{ margin: 0 }}>Tap a round to enter or edit its scores.</p>
      {rounds.map((r) => {
        const ms = matches.filter((m) => m.roundId === r.id);
        const done = ms.filter(isScored).length;
        return (
          <button key={r.id} className="card" style={{ textAlign: 'left', width: '100%' }} onClick={() => go('round', r.index)}>
            <div className="row" style={{ marginBottom: 6 }}>
              <strong className="grow">Round {r.index}</strong>
              <span className="muted small">{done === ms.length ? 'Complete' : `${done}/${ms.length} scored`}</span>
            </div>
            {ms.map((m) => (
              <div key={m.id} className="mini-match">
                <span className="t right">{m.teamA.map(nameOf).join(' & ')}</span>
                <span className={`s ${isScored(m) ? '' : 'pending'}`}>{isScored(m) ? `${m.scoreA}–${m.scoreB}` : `Ct ${m.court}`}</span>
                <span className="t">{m.teamB.map(nameOf).join(' & ')}</span>
              </div>
            ))}
            {r.sitOutIds.length > 0 && <div className="muted small" style={{ marginTop: 4 }}>Sitting out: {r.sitOutIds.map(nameOf).join(', ')}</div>}
          </button>
        );
      })}
    </div>
  );
}

// ---------------- Leaderboard ----------------

function LeaderboardView({ data, readOnly, onLeave }: { data: EventData; readOnly: boolean; onLeave: (to: string) => void }) {
  const { event, matches, rounds, eventPlayers } = data;
  const act = useAction();
  const toast = useToast();
  const rows = useMemo(() => computeLeaderboard(eventPlayers, matches), [eventPlayers, matches]);
  const anyLive = useLiveQuery(() => db.events.where('status').equals('live').first(), []);
  const roundsPlayed = rounds.filter((r) => matches.some((m) => m.roundId === r.id && isScored(m))).length;

  // Render the image ahead of time so sharing happens straight from the tap (iOS requires this).
  const [image, setImage] = useState<File | null>(null);
  useEffect(() => {
    let cancelled = false;
    setImage(null);
    leaderboardImage(event, rows, roundsPlayed).then((f) => !cancelled && setImage(f)).catch(() => {});
    return () => { cancelled = true; };
  }, [event, rows, roundsPlayed]);

  const unscored = matches.filter((m) => !isScored(m)).length;

  return (
    <div className="stack">
      <div className="list">
        <table className="lb">
          <thead>
            <tr><th>#</th><th>Player</th><th>P</th><th>Pts</th><th>Avg</th><th>+/−</th><th>W</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.playerId} className={r.rank === 1 ? 'top' : ''}>
                <td className="rank">{r.rankLabel}</td>
                <td className="player">{r.name}</td>
                <td className="muted">{r.played}</td>
                <td>{r.total}</td>
                <td className="avg">{fmtAverage(r.average)}</td>
                <td>{fmtDiff(r.diffPerMatch)}</td>
                <td>{r.wins}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        P = matches played, Avg = points per match, +/− = points difference per match, W = wins.
        Ranked by Avg, then +/−, then total points.
      </p>

      <div className="btn-row">
        <button className="btn" onClick={async () => {
          const r = await shareText(leaderboardText(event, rows));
          if (r === 'copied') toast('Leaderboard copied');
        }}><IconShare /> Share text</button>
        <button className="btn" disabled={!image} onClick={async () => {
          if (!image) return;
          const r = await shareFile(image);
          if (r === 'downloaded') toast('Image downloaded');
        }}><IconShare /> Share image</button>
      </div>

      <div className="section-title">Event</div>
      {!readOnly ? (
        <button className="btn primary block" onClick={async () => {
          if (!matches.some(isScored)) {
            if (!confirm('No scores have been entered. Discard this event? It won’t be saved to past events.')) return;
            if (await act(() => repo.deleteEvent(event.id), 'Event discarded')) onLeave('/');
            return;
          }
          const msg = unscored > 0
            ? `${unscored} match${unscored === 1 ? ' has' : 'es have'} no score. Finish the event anyway? Unscored matches won’t count.`
            : 'Finish this event? It will move to past events.';
          if (!confirm(msg)) return;
          if (await act(() => repo.finishEvent(event.id), 'Event finished')) onLeave('/');
        }}>Finish event</button>
      ) : (
        !anyLive && <button className="btn block" onClick={() => act(() => repo.reopenEvent(event.id), 'Event reopened')}>Reopen event</button>
      )}
      <button className="btn danger block" onClick={async () => {
        if (!confirm(`Delete “${event.name}” and all its rounds and scores? This can’t be undone.`)) return;
        if (await act(() => repo.deleteEvent(event.id), 'Event deleted')) onLeave(readOnly ? '/history' : '/');
      }}>Delete event</button>
    </div>
  );
}
