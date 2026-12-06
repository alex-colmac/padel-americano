import { useState } from 'react';
import * as repo from '../db/repo';
import { TopBar, useAction } from '../ui/common';
import { usePlayers } from '../ui/hooks';
import type { Player } from '../domain/types';

export default function Players() {
  const players = usePlayers();
  const act = useAction();
  const [name, setName] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const sorted = (players ?? []).slice().sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
  const active = sorted.filter((p) => !p.archived);
  const archived = sorted.filter((p) => p.archived);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await act(() => repo.addPlayer(name), `Added ${name.trim()}`)) setName('');
  };

  return (
    <>
      <TopBar title="Players" back="/" />
      <main className="page">
        <form onSubmit={add} className="row">
          <input className="input grow" placeholder="New player name" value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="words" enterKeyHint="done" />
          <button className="btn primary" disabled={!name.trim()}>Add</button>
        </form>

        <div className="section-title">Roster ({active.length})</div>
        <div className="list">
          {active.length === 0 && <div className="empty">No players yet. Add your group above.</div>}
          {active.map((p) => <PlayerRow key={p.id} player={p} />)}
        </div>

        {archived.length > 0 && (
          <>
            <button className="btn sm" style={{ marginTop: 18 }} onClick={() => setShowArchived((s) => !s)}>
              {showArchived ? 'Hide' : 'Show'} archived ({archived.length})
            </button>
            {showArchived && (
              <div className="list" style={{ marginTop: 10 }}>
                {archived.map((p) => <PlayerRow key={p.id} player={p} />)}
              </div>
            )}
          </>
        )}
        <p className="muted small" style={{ marginTop: 18 }}>
          Archived players are hidden when setting up events but still appear in past results.
        </p>
      </main>
    </>
  );
}

function PlayerRow({ player }: { player: Player }) {
  const act = useAction();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(player.name);

  if (editing) {
    return (
      <form
        className="list-item"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act(() => repo.renamePlayer(player.id, name))) setEditing(false);
        }}
      >
        <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} autoFocus autoCapitalize="words" />
        <button className="btn sm primary">Save</button>
        <button type="button" className="btn sm" onClick={() => { setName(player.name); setEditing(false); }}>Cancel</button>
      </form>
    );
  }
  return (
    <div className="list-item">
      <span className="grow" style={{ fontWeight: 600, opacity: player.archived ? 0.6 : 1 }}>{player.name}</span>
      <button className="btn sm" onClick={() => setEditing(true)}>Rename</button>
      <button className="btn sm" onClick={() => act(() => repo.setArchived(player.id, !player.archived), player.archived ? 'Restored' : 'Archived')}>
        {player.archived ? 'Restore' : 'Archive'}
      </button>
    </div>
  );
}
