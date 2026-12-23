import React from 'react';
import { nameOf } from './util.js';
import { TICKET_INFO, clueText } from '../../shared/rules.js';

const sign = (n) => (n > 0 ? `+${n}` : String(n));

export default function Results({ g, onRules }) {
  const { view, act } = g;
  const r = view.results;
  const host = view.you === view.hostId;
  const byId = (id) => nameOf(view.players, id);
  const winners = r.score.winners;
  const order = r.score.ranking;
  return (
    <main className="results">
      <header className="top">
        <h1 className="brand">Secret Number</h1>
        <div className="row"><button className="link" onClick={onRules}>Rules</button><button onClick={g.leave}>Leave</button></div>
      </header>
      <section className="card hero-result">
        <span className="muted">{winners.length > 1 ? 'Shared first place' : 'Winner'}</span>
        <h2 className="winner">{winners.map(byId).join(' & ')}</h2>
        <span className="mono big-score">{sign(r.score.rows[winners[0]].total)} points</span>
        {winners.includes(view.you) && <span className="you-won">That’s you.</span>}
      </section>

      <section className="reveal">
        {order.map((row, i) => {
          const b = r.score.rows[row.id];
          const me = row.id === view.you;
          return (
            <article key={row.id} className={`card pcard ${me ? 'me' : ''}`} style={{ '--i': i }}>
              <div className="pc-head">
                <span className="rank mono">#{row.rank}</span>
                <b className="grow">{byId(row.id)}{me && <em className="muted"> (you)</em>}</b>
                <span className="mono total">{sign(b.total)}</span>
              </div>
              <div className="secret mono" aria-label={`Secret number ${r.numbers[row.id]}`}>{r.numbers[row.id]}</div>
              <dl className="break">
                <div><dt>Own number</dt><dd className="mono">{sign(b.own)}</dd></div>
                <div><dt>Other players</dt><dd className="mono">{sign(b.others)}</dd></div>
                <div><dt>All-correct bonus</dt><dd className="mono">{sign(b.bonus)}</dd></div>
                <div><dt>Guessed by {b.guessedBy}</dt><dd className="mono">{sign(b.guessedByPenalty)}</dd></div>
                {b.tickets !== 0 && <div><dt>Extra tickets</dt><dd className="mono">{sign(b.tickets)}</dd></div>}
              </dl>
            </article>
          );
        })}
      </section>

      <section className="card">
        <h2>Who guessed what</h2>
        <p className="muted fine">Rows are guessers, columns are the players being guessed. Green is correct, red is wrong.</p>
        <div className="scroll">
          <table className="matrix">
            <thead><tr><th /> {order.map((o) => <th key={o.id}>{byId(o.id)}<small className="mono block">{r.numbers[o.id]}</small></th>)}</tr></thead>
            <tbody>
              {order.map((guesser) => (
                <tr key={guesser.id}>
                  <th>{byId(guesser.id)}</th>
                  {order.map((t) => {
                    const v = r.sheets[guesser.id][t.id];
                    const cls = v == null ? 'blank' : v === r.numbers[t.id] ? 'right' : 'wrong';
                    return <td key={t.id} className={`mono ${cls}`}>{v ?? '–'}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>Every contact</h2>
        {r.contacts.length === 0 && <p className="muted">Nobody made contact this game.</p>}
        <ul className="activity">
          {r.contacts.map((c) => (
            <li key={c.id} className="fine">
              <b>{byId(c.a)}</b> ({r.numbers[c.a]}) and <b>{byId(c.b)}</b> ({r.numbers[c.b]}) played {TICKET_INFO[c.type].label}: <span className="mono">{clueText(c.clue)}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="row center-row">
        {host ? <button className="primary big" onClick={() => act('rematch')}>Play again with the same players</button> : <p className="muted">Waiting for the host to start another game. Scores start fresh each game.</p>}
      </div>
    </main>
  );
}
