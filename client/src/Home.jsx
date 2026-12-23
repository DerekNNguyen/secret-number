import React, { useState } from 'react';

export default function Home({ g, onRules }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (fn) => { setBusy(true); await fn(); setBusy(false); };
  return (
    <main className="home">
      <div className="home-mark" aria-hidden="true">
        <span>?</span><span>?</span>
      </div>
      <h1>Secret Number</h1>
      <p className="lede">Everyone holds a number between 1 and 100 that no one can see, not even its owner. Trade clues, trust the right people, and work out yours before the clock runs out.</p>
      <div className="card form">
        <label>
          Your name
          <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Player name" autoComplete="nickname" />
        </label>
        <button className="primary" disabled={busy || !name.trim()} onClick={() => go(() => g.create(name))}>Create a room</button>
        <div className="or"><span>or join with a code</span></div>
        <div className="row">
          <input className="code-input" value={code} maxLength={5} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CODE" aria-label="Room code" />
          <button disabled={busy || !name.trim() || code.length < 5} onClick={() => go(() => g.join(code, name))}>Join room</button>
        </div>
      </div>
      <button className="link" onClick={onRules}>How the game works</button>
      <p className="fine">2 to 12 players. A fan-made recreation, not affiliated with Netflix or the show’s producers.</p>
    </main>
  );
}
