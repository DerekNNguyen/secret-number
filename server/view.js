import { MAX_PLAYERS, MIN_PLAYERS } from './room.js';

/**
 * The ONLY function that turns room state into something sent to a client.
 * It never includes room.numbers, other players' sheets, other players' tickets,
 * other players' contact results or other players' DMs. Results appear only in the results phase.
 */
export function viewFor(room, pid) {
  const phase = room.phase;
  const inGame = phase !== 'lobby';
  const dms = {};
  for (const [key, list] of room.dms) {
    const [x, y] = key.split('|');
    if (x !== pid && y !== pid) continue;
    dms[x === pid ? y : x] = list.map((m) => ({ id: m.id, from: m.from, text: m.text, at: m.at }));
  }
  const view = {
    code: room.code,
    phase,
    gameNo: room.gameNo,
    serverTime: room.now(),
    deadline: room.deadline,
    you: pid,
    hostId: room.hostId,
    limits: { min: MIN_PLAYERS, max: MAX_PLAYERS },
    settings: room.settings,
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      isHost: p.id === room.hostId,
      ...(phase === 'answering' || phase === 'results' ? { submitted: room.submitted.has(p.id) } : {}),
    })),
  };
  if (inGame) {
    view.tickets = room.tickets[pid] ?? {};
    view.boughtExtra = Boolean(room.extra[pid]);
    view.sheet = room.sheets[pid] ?? {};
    view.submitted = room.submitted.has(pid);
    view.notices = room.notices[pid] ?? [];
    view.dms = dms;
    view.contactRooms = room.waiting.map((w) => (w ? { by: w.pid, withId: w.withId } : null));
    view.myContacts = room.contacts
      .filter((c) => c.a === pid || c.b === pid)
      .map((c) => ({ id: c.id, other: c.a === pid ? c.b : c.a, room: c.room, type: c.type, clue: c.clue, at: c.at }));
    view.activity = room.contacts.map((c) => ({ id: c.id, a: c.a, b: c.b, room: c.room, at: c.at }));
  }
  if (phase === 'results') view.results = room.results;
  return view;
}
