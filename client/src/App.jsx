import React, { useState } from 'react';
import { useGame } from './net.js';
import Home from './Home.jsx';
import Lobby from './Lobby.jsx';
import Game from './Game.jsx';
import Results from './Results.jsx';
import Rules from './Rules.jsx';

export default function App() {
  const g = useGame();
  const [rules, setRules] = useState(false);
  const { view } = g;
  let screen;
  if (g.resuming) screen = <div className="center muted">Reconnecting to your game…</div>;
  else if (!view) screen = <Home g={g} onRules={() => setRules(true)} />;
  else if (view.phase === 'lobby') screen = <Lobby g={g} onRules={() => setRules(true)} />;
  else if (view.phase === 'results') screen = <Results g={g} onRules={() => setRules(true)} />;
  else screen = <Game g={g} onRules={() => setRules(true)} />;
  return (
    <>
      {!g.online && !g.resuming && <div className="banner" role="status">Connection lost. Trying to reconnect…</div>}
      {screen}
      {rules && <Rules onClose={() => setRules(false)} />}
      {g.toast && <div className="toast" role="alert">{g.toast}</div>}
    </>
  );
}
