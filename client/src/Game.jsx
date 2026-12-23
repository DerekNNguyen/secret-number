import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TICKET_INFO, TICKET_TYPES, clueText } from '../../shared/rules.js';
import { useMedia, useNow } from './net.js';
import { fmtTime, nameOf, timeOfDay } from './util.js';

const hint = (type, name) => ({
  plus: `Sum of your number and ${name}’s`,
  multiply: `Last digit of your number × ${name}’s`,
  divide: `Larger ÷ smaller, whole part only`,
  zero: `Zero digits in the numbers between yours and ${name}’s`,
}[type]);

function useMarks(view) {
  const key = `secret-number:marks:${view.code}:${view.you}:${view.gameNo}`;
  const [marks, setMarks] = useState(() => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(marks)); } catch { /* ignore */ } }, [key, marks]);
  return [marks, setMarks];
}

export default function Game({ g, onRules }) {
  const { view, act } = g;
  const wide = useMedia('(min-width: 1060px)');
  const now = useNow(g.now);
  const others = view.players.filter((p) => p.id !== view.you);
  const [tab, setTab] = useState('board');
  const [side, setSide] = useState('contact');
  const [target, setTarget] = useState(view.you);
  const [ticket, setTicket] = useState('plus');
  const [partner, setPartner] = useState(others[0]?.id ?? '');
  const [openThread, setOpenThread] = useState(null);
  const [read, setRead] = useState({});
  const [marks, setMarks] = useMarks(view);
  const answering = view.phase === 'answering';
  const host = view.you === view.hostId;

  useEffect(() => { if (answering) { setTab('sheet'); setSide('sheet'); } }, [answering]);

  const unread = Object.entries(view.dms).reduce((n, [id, list]) => n + Math.max(0, list.filter((m) => m.from !== view.you).length - (read[id] ?? 0)), 0);
  const saveGuess = (id, n) => act('sheet:save', { sheet: { ...view.sheet, [id]: n } });
  const remaining = view.deadline ? view.deadline - now : 0;

  const goMessage = (id) => { setOpenThread(id); setTab('messages'); setSide('messages'); };
  const goMeet = (id) => { setPartner(id); setTab('contact'); setSide('contact'); };

  const panels = {
    board: <Board view={view} marks={marks} setMarks={setMarks} target={target} setTarget={setTarget} saveGuess={saveGuess} />,
    players: <Rail view={view} onMessage={goMessage} onMeet={goMeet} read={read} />,
    contact: <ContactPanel view={view} act={act} ticket={ticket} setTicket={setTicket} partner={partner} setPartner={setPartner} others={others} />,
    messages: <Messages view={view} act={act} open={openThread} setOpen={setOpenThread} read={read} setRead={setRead} />,
    sheet: <Sheet view={view} act={act} answering={answering} />,
  };
  const sideTabs = [['contact', 'Contact'], ['messages', 'Messages'], ['sheet', 'Answers']];
  const tabs = [['board', 'Board'], ['players', 'Players'], ...sideTabs];
  const badge = (id) => (id === 'messages' && unread > 0 ? <i className="badge">{unread}</i> : null);

  return (
    <div className="game">
      <header className="top">
        <h1 className="brand">Secret Number</h1>
        <div className="phase">
          <span className="phase-name">{answering ? 'Answer sheet' : 'Investigation'}</span>
          <span className={`timer ${remaining < 60_000 ? 'urgent' : ''}`} aria-live="off">{fmtTime(remaining)}</span>
        </div>
        <div className="row">
          {host && !answering && <button className="small" onClick={() => window.confirm('End the investigation now and open the answer sheets?') && act('endEarly')}>End early</button>}
          <button className="link" onClick={onRules}>Rules</button>
          <button className="small" onClick={() => window.confirm('Leave this game? You can rejoin from this device until it ends.') && g.leave()}>Leave</button>
        </div>
      </header>
      {answering && <div className="notice-bar">Time to commit. Fill in your answer sheet and submit before the timer ends. Drafts are submitted automatically when it runs out.</div>}

      {wide ? (
        <div className="layout">
          <aside className="col">{panels.players}</aside>
          <section className="col">{panels.board}</section>
          <aside className="col">
            <nav className="tabs" role="tablist">
              {sideTabs.map(([id, label]) => (
                <button key={id} role="tab" aria-selected={side === id} className={side === id ? 'on' : ''} onClick={() => setSide(id)}>{label}{badge(id)}</button>
              ))}
            </nav>
            {panels[side]}
          </aside>
        </div>
      ) : (
        <>
          <div className="layout single">{panels[tab]}</div>
          <nav className="tabbar" role="tablist">
            {tabs.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}{badge(id)}</button>
            ))}
          </nav>
        </>
      )}
    </div>
  );
}

/* ---------- Players ---------- */
function Rail({ view, onMessage, onMeet, read }) {
  return (
    <section className="card">
      <h2>Players</h2>
      <ul className="plist">
        {view.players.map((p) => {
          const thread = view.dms[p.id] ?? [];
          const unread = Math.max(0, thread.filter((m) => m.from !== view.you).length - (read[p.id] ?? 0));
          const me = p.id === view.you;
          return (
            <li key={p.id} className={me ? 'me' : ''}>
              <span className="avatar">{p.name[0].toUpperCase()}</span>
              <span className="grow">
                {p.name}{me && <em className="muted"> (you)</em>}
                <small className="muted block">{p.connected ? (p.submitted ? 'Submitted answers' : 'Online') : 'Disconnected'}</small>
              </span>
              <span className={`dot ${p.connected ? 'on' : ''}`} />
              {!me && view.phase === 'investigation' && <button className="small" onClick={() => onMeet(p.id)}>Meet</button>}
              {!me && <button className="small" onClick={() => onMessage(p.id)}>Message{unread > 0 && <i className="badge">{unread}</i>}</button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------- Number board ---------- */
function Board({ view, marks, setMarks, target, setTarget, saveGuess }) {
  const [mode, setMode] = useState('rule');
  const locked = view.submitted;
  const tm = marks[target] || {};
  const guess = view.sheet[target];
  const elsewhere = useMemo(() => {
    const m = {};
    for (const [id, n] of Object.entries(view.sheet)) if (id !== target) m[n] = id;
    return m;
  }, [view.sheet, target]);
  const ruled = Object.values(tm).filter(Boolean).length;
  const click = (n) => {
    if (mode === 'rule') setMarks({ ...marks, [target]: { ...tm, [n]: !tm[n] } });
    else if (!locked) saveGuess(target, guess === n ? null : n);
  };
  const who = target === view.you ? 'your number' : `${nameOf(view.players, target)}’s number`;
  return (
    <section className="card board-card">
      <h2>Number board</h2>
      <p className="muted fine">Your private notes. Pick whose number you are working on, cross out what it can’t be, and lock in your best guess.</p>
      <div className="chips" role="tablist" aria-label="Whose number">
        {[...view.players].sort((a, b) => (a.id === view.you ? -1 : b.id === view.you ? 1 : 0)).map((p) => (
          <button key={p.id} role="tab" aria-selected={target === p.id} className={`chip-btn ${target === p.id ? 'on' : ''}`} onClick={() => setTarget(p.id)}>
            {p.id === view.you ? 'You' : p.name}
            {view.sheet[p.id] != null && <b className="mono">{view.sheet[p.id]}</b>}
          </button>
        ))}
      </div>
      <div className="board-bar">
        <div className="seg" role="group" aria-label="Tap action">
          <button className={mode === 'rule' ? 'on' : ''} onClick={() => setMode('rule')}>Cross out</button>
          <button className={mode === 'guess' ? 'on' : ''} onClick={() => setMode('guess')} disabled={locked}>Lock guess</button>
        </div>
        <span className="muted fine">{100 - ruled} possible for {who}</span>
      </div>
      <div className="board" role="grid">
        {Array.from({ length: 100 }, (_, i) => i + 1).map((n) => {
          const cls = ['cell', 'mono', tm[n] ? 'ruled' : '', guess === n ? 'guess' : '', elsewhere[n] ? 'taken' : ''].join(' ');
          return (
            <button key={n} className={cls} onClick={() => click(n)} aria-label={`${n}${tm[n] ? ', crossed out' : ''}${guess === n ? ', your guess' : ''}`} title={elsewhere[n] ? `Already your guess for ${nameOf(view.players, elsewhere[n])}` : undefined}>{n}</button>
          );
        })}
      </div>
      <p className="muted fine">A dot marks a number you already guessed for another player. Numbers are never shared between players.</p>
    </section>
  );
}

/* ---------- Contact ---------- */
function ContactPanel({ view, act, ticket, setTicket, partner, setPartner, others }) {
  const s = view.settings;
  const waitingIn = view.contactRooms.findIndex((r) => r?.by === view.you);
  const live = view.phase === 'investigation';
  const canUse = live && (view.tickets[ticket] ?? 0) > 0;
  const pName = nameOf(view.players, partner);
  return (
    <div className="stack">
      <section className="card">
        <h2>Your tickets</h2>
        <div className="tickets">
          {TICKET_TYPES.map((t) => (
            <button key={t} className={`ticket t-${t} ${ticket === t ? 'on' : ''}`} onClick={() => setTicket(t)} disabled={!live} aria-pressed={ticket === t}>
              <span className="sym mono">{TICKET_INFO[t].symbol}</span>
              <span>{TICKET_INFO[t].label}</span>
              <b className="mono">×{view.tickets[t] ?? 0}</b>
            </button>
          ))}
        </div>
        <p className="muted fine">{TICKET_INFO[ticket].blurb}</p>
        {live && s.allowExtraSet && !view.boughtExtra && (
          <button className="small" onClick={() => act('ticket:buy')}>Buy an extra set (−{s.extraSetCost} point{s.extraSetCost === 1 ? '' : 's'})</button>
        )}
      </section>

      {live && (
        <section className="card">
          <h2>Contact rooms</h2>
          <p className="muted fine">Agree on a ticket type with your partner first. Both of you must play the same one.</p>
          <label>Meeting with
            <select value={partner} onChange={(e) => setPartner(e.target.value)}>
              {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <div className="rooms">
            {view.contactRooms.map((r, i) => {
              const mine = r?.by === view.you;
              const invited = r && !mine && r.withId === view.you;
              return (
                <div key={i} className={`room ${invited ? 'invited' : ''} ${r ? 'busy' : ''}`}>
                  <b>Room {i + 1}</b>
                  <span className="muted fine">
                    {!r && 'Free'}
                    {mine && `Waiting for ${nameOf(view.players, r.withId)}…`}
                    {invited && `${nameOf(view.players, r.by)} is waiting for you`}
                    {r && !mine && !invited && 'In use'}
                  </span>
                  {!r && <button className="small primary" disabled={!canUse || !partner || waitingIn >= 0} onClick={() => act('contact:enter', { room: i, ticket, withId: partner })}>Enter with {pName || '…'}</button>}
                  {mine && <button className="small" onClick={() => act('contact:leave')}>Leave room</button>}
                  {invited && <button className="small primary" disabled={!canUse} onClick={() => act('contact:enter', { room: i, ticket })}>Join with {TICKET_INFO[ticket].label}</button>}
                </div>
              );
            })}
          </div>
          {s.allowTransfers && (
            <button className="small" disabled={!canUse || !partner} onClick={() => act('ticket:give', { to: partner, ticket })}>Give a {TICKET_INFO[ticket].label} ticket to {pName}</button>
          )}
        </section>
      )}

      <section className="card">
        <h2>Your clues</h2>
        {view.myContacts.length === 0 && <p className="muted">No clues yet. Meet someone in a contact room to get your first one.</p>}
        <ul className="clues">
          {[...view.myContacts].reverse().map((c) => {
            const name = nameOf(view.players, c.other);
            return (
              <li key={c.id} className={`clue t-${c.type}`}>
                <span className="chip">{TICKET_INFO[c.type].symbol}</span>
                <div className="grow">
                  <b>{TICKET_INFO[c.type].label}</b> with {name}
                  <small className="muted block">{hint(c.type, name)} · {timeOfDay(c.at)}</small>
                </div>
                <span className="result mono">{clueText(c.clue)}</span>
              </li>
            );
          })}
        </ul>
        {view.notices.length > 0 && (
          <ul className="notices">{[...view.notices].reverse().slice(0, 4).map((n, i) => <li key={i} className="muted fine">{timeOfDay(n.at)} · {n.text}</li>)}</ul>
        )}
      </section>

      <section className="card">
        <h2>Who has met</h2>
        <p className="muted fine">Everyone can see that a contact happened, but not which ticket or what it showed.</p>
        {view.activity.length === 0 && <p className="muted fine">No contacts yet.</p>}
        <ul className="activity">
          {[...view.activity].reverse().map((a) => <li key={a.id} className="fine">{nameOf(view.players, a.a)} and {nameOf(view.players, a.b)} met in Room {a.room + 1} <span className="muted">· {timeOfDay(a.at)}</span></li>)}
        </ul>
      </section>
    </div>
  );
}

/* ---------- Messages ---------- */
function Messages({ view, act, open, setOpen, read, setRead }) {
  const [text, setText] = useState('');
  const endRef = useRef(null);
  const thread = open ? view.dms[open] ?? [] : [];
  const incoming = thread.filter((m) => m.from !== view.you).length;
  useEffect(() => { if (open) setRead((r) => (r[open] === incoming ? r : { ...r, [open]: incoming })); }, [open, incoming, setRead]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [thread.length, open]);
  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() || !open) return;
    const r = await act('dm', { to: open, text });
    if (r.ok) setText('');
  };
  if (!open) {
    return (
      <section className="card">
        <h2>Private messages</h2>
        <p className="muted fine">Only you and the recipient can read these. Anyone can claim anything, so verify what you are told.</p>
        <ul className="plist">
          {view.players.filter((p) => p.id !== view.you).map((p) => {
            const list = view.dms[p.id] ?? [];
            const unread = Math.max(0, list.filter((m) => m.from !== view.you).length - (read[p.id] ?? 0));
            return (
              <li key={p.id}>
                <span className="avatar">{p.name[0].toUpperCase()}</span>
                <button className="link grow left" onClick={() => setOpen(p.id)}>{p.name}<small className="muted block">{list.length ? list[list.length - 1].text.slice(0, 48) : 'No messages yet'}</small></button>
                {unread > 0 && <i className="badge">{unread}</i>}
              </li>
            );
          })}
        </ul>
      </section>
    );
  }
  return (
    <section className="card thread">
      <div className="row between"><h2>{nameOf(view.players, open)}</h2><button className="small" onClick={() => setOpen(null)}>All conversations</button></div>
      <div className="msgs">
        {thread.length === 0 && <p className="muted fine">Say something. Only {nameOf(view.players, open)} will see it.</p>}
        {thread.map((m) => (
          <div key={m.id} className={`msg ${m.from === view.you ? 'mine' : ''}`}><span>{m.text}</span><small className="muted">{timeOfDay(m.at)}</small></div>
        ))}
        <div ref={endRef} />
      </div>
      <form className="row" onSubmit={send}>
        <input value={text} maxLength={400} onChange={(e) => setText(e.target.value)} placeholder="Write a message" aria-label="Message" />
        <button className="primary" disabled={!text.trim()}>Send</button>
      </form>
    </section>
  );
}

/* ---------- Answer sheet ---------- */
function Sheet({ view, act, answering }) {
  const [draft, setDraft] = useState({});
  useEffect(() => { setDraft(Object.fromEntries(Object.entries(view.sheet).map(([k, v]) => [k, String(v)]))); }, [view.sheet]);
  const ordered = [...view.players].sort((a, b) => (a.id === view.you ? -1 : b.id === view.you ? 1 : 0));
  const parsed = (id) => { const v = (draft[id] ?? '').trim(); return v === '' ? null : Number(v); };
  const invalid = (id) => { const v = parsed(id); return v !== null && !(Number.isInteger(v) && v >= 1 && v <= 100); };
  const counts = {};
  ordered.forEach((p) => { const v = parsed(p.id); if (v !== null) counts[v] = (counts[v] || 0) + 1; });
  const hasInvalid = ordered.some((p) => invalid(p.id));
  const buildSheet = () => Object.fromEntries(ordered.map((p) => [p.id, parsed(p.id)]).filter(([, v]) => v !== null));
  const commit = () => { if (!hasInvalid && !view.submitted) act('sheet:save', { sheet: buildSheet() }); };
  const filled = ordered.filter((p) => parsed(p.id) !== null).length;
  return (
    <section className="card">
      <h2>Answer sheet</h2>
      <p className="muted fine">Guess every number, yours included. Blank answers score nothing, wrong ones cost points. Your guesses stay hidden until the game ends.</p>
      <ul className="sheet">
        {ordered.map((p) => {
          const me = p.id === view.you;
          const dup = parsed(p.id) !== null && counts[parsed(p.id)] > 1;
          return (
            <li key={p.id}>
              <span className="avatar">{p.name[0].toUpperCase()}</span>
              <label className="grow" htmlFor={`g-${p.id}`}>{me ? 'Your number' : `${p.name}’s number`}</label>
              <input id={`g-${p.id}`} className={`mono num ${invalid(p.id) ? 'bad' : ''}`} inputMode="numeric" maxLength={3} placeholder="–" disabled={view.submitted}
                value={draft[p.id] ?? ''} onChange={(e) => setDraft({ ...draft, [p.id]: e.target.value.replace(/\D/g, '') })}
                onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
              {dup && <span className="warn" title="Two players cannot share a number">Duplicate</span>}
            </li>
          );
        })}
      </ul>
      {hasInvalid && <p className="warn fine">Numbers must be between 1 and 100.</p>}
      {answering && !view.submitted && (
        <button className="primary big" disabled={hasInvalid} onClick={() => act('sheet:submit', { sheet: buildSheet() })}>Submit final answers ({filled} of {ordered.length} filled)</button>
      )}
      {view.submitted && <p className="center">Answers submitted. Waiting for the others…</p>}
      {!answering && <p className="muted fine">The answer sheet opens for final submission when the investigation ends. You can draft here any time.</p>}
    </section>
  );
}
