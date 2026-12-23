import React from 'react';

export default function Lobby({ g, onRules }) {
  const { view, act } = g;
  const host = view.you === view.hostId;
  const s = view.settings;
  const set = (patch) => act('settings', { settings: { ...s, ...patch } });
  const num = (key, lo, hi) => (e) => { const v = Number(e.target.value); if (Number.isInteger(v) && v >= lo && v <= hi) set({ [key]: v }); };
  const ready = view.players.length >= view.limits.min;
  return (
    <main className="lobby">
      <header className="top">
        <h1 className="brand">Secret Number</h1>
        <div className="row"><button className="link" onClick={onRules}>Rules</button><button onClick={g.leave}>Leave</button></div>
      </header>
      <section className="card code-card">
        <span className="muted">Room code</span>
        <button className="code" title="Copy code" onClick={() => { navigator.clipboard?.writeText(view.code); g.flash('Code copied.'); }}>{view.code}</button>
        <span className="muted">Share this code. Players can join until the game starts.</span>
      </section>
      <div className="lobby-grid">
        <section className="card">
          <h2>Players <span className="muted">{view.players.length} of {view.limits.max}</span></h2>
          <ul className="plist">
            {view.players.map((p) => (
              <li key={p.id}>
                <span className="avatar">{p.name[0].toUpperCase()}</span>
                <span className="grow">{p.name}{p.id === view.you && <em className="muted"> (you)</em>}</span>
                {p.isHost && <span className="tag">Host</span>}
                <span className={`dot ${p.connected ? 'on' : ''}`} title={p.connected ? 'Connected' : 'Disconnected'} />
              </li>
            ))}
          </ul>
        </section>
        <section className="card settings">
          <h2>Game settings</h2>
          <label>Investigation time (minutes)
            <input type="number" min="5" max="120" value={s.durationMin} disabled={!host} onChange={num('durationMin', 5, 120)} />
          </label>
          <label>Answer sheet time (seconds)
            <input type="number" min="60" max="600" step="10" value={s.answerSec} disabled={!host} onChange={num('answerSec', 60, 600)} />
          </label>
          <label>Extra ticket set cost (points)
            <input type="number" min="0" max="5" value={s.extraSetCost} disabled={!host} onChange={num('extraSetCost', 0, 5)} />
          </label>
          <label className="check"><input type="checkbox" checked={s.allowExtraSet} disabled={!host} onChange={(e) => set({ allowExtraSet: e.target.checked })} /> Allow buying an extra ticket set</label>
          <label className="check"><input type="checkbox" checked={s.allowTransfers} disabled={!host} onChange={(e) => set({ allowTransfers: e.target.checked })} /> Allow giving tickets to other players</label>
          {!host && <p className="muted fine">Only the host can change settings.</p>}
        </section>
      </div>
      {host ? (
        <button className="primary big" disabled={!ready} onClick={() => act('start')}>{ready ? 'Start the game' : `Waiting for ${view.limits.min - view.players.length} more player`}</button>
      ) : (
        <p className="center muted">Waiting for the host to start…</p>
      )}
    </main>
  );
}
