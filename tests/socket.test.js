import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect } from 'socket.io-client';
import { createApp } from '../server/app.js';

let server, url;
const clients = [];

beforeAll(async () => {
  server = createApp({});
  const port = await server.listen(0);
  url = `http://localhost:${port}`;
});
afterAll(async () => {
  clients.forEach((c) => c.close());
  await server.close();
});

function client() {
  const s = connect(url, { transports: ['websocket'], forceNew: true });
  const log = [];
  s.on('state', (v) => log.push(v));
  s.log = log;
  s.last = () => log[log.length - 1];
  clients.push(s);
  return new Promise((res) => s.on('connect', () => res(s)));
}
const emit = (s, ev, payload) => new Promise((res) => s.emit(ev, payload, res));
const act = (s, type, extra = {}) => emit(s, 'act', { type, ...extra });
const settle = () => new Promise((r) => setTimeout(r, 80));
const walkKeys = (o, out = []) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { out.push(k); walkKeys(v, out); } return out; };

describe('multiplayer over real sockets', () => {
  it('plays a full game with synchronized state, private info and reconnection', async () => {
    const [s1, s2, s3] = await Promise.all([client(), client(), client()]);
    const created = await emit(s1, 'room:create', { name: 'Ana' });
    expect(created.ok).toBe(true);
    const code = created.code;
    const j2 = await emit(s2, 'room:join', { code: code.toLowerCase(), name: 'Ben' });
    const j3 = await emit(s3, 'room:join', { code, name: 'Cy' });
    expect(j2.ok && j3.ok).toBe(true);
    expect((await emit(s3, 'room:join', { code, name: 'Cy' })).ok).toBe(false); // duplicate name
    expect((await emit(s3, 'room:join', { code: 'ZZZZZ', name: 'X' })).error).toMatch(/No room/);
    await settle();
    expect(s1.last().players).toHaveLength(3);
    expect(s3.last().players).toHaveLength(3);

    // Server-side validation: non-host can't start; invalid actions are rejected
    expect((await act(s2, 'start')).ok).toBe(false);
    expect((await act(s1, 'nonsense')).ok).toBe(false);
    expect((await act(s1, 'start')).ok).toBe(true);
    await settle();
    const room = server.rooms.get(code);
    const ids = { a: s1.last().you, b: s2.last().you, c: s3.last().you };
    room._debugSetNumbers({ [ids.a]: 59, [ids.b]: 7, [ids.c]: 34 });

    // Contact between Ana and Ben; Cy must learn nothing but that it happened
    expect((await act(s1, 'contact:enter', { room: 0, ticket: 'plus', withId: ids.b })).status).toBe('waiting');
    expect((await act(s3, 'contact:enter', { room: 0, ticket: 'plus', withId: ids.a })).ok).toBe(false);
    expect((await act(s2, 'contact:enter', { room: 0, ticket: 'zero' })).ok).toBe(false); // mismatch
    expect((await act(s2, 'contact:enter', { room: 0, ticket: 'plus' })).status).toBe('resolved');
    await settle();
    expect(s1.last().myContacts[0].clue).toEqual({ kind: 'value', value: 66 });
    expect(s2.last().myContacts[0].clue).toEqual({ kind: 'value', value: 66 });
    expect(s3.last().myContacts).toHaveLength(0);
    expect(s3.last().activity).toHaveLength(1);

    // Private message
    expect((await act(s1, 'dm', { to: ids.b, text: 'ally?' })).ok).toBe(true);
    await settle();
    expect(s2.last().dms[ids.a][0].text).toBe('ally?');
    expect(JSON.stringify(s3.log)).not.toContain('ally?');

    // Reconnect: Ben drops and resumes with his token
    const token = j2.token;
    s2.close();
    await settle();
    expect(s1.last().players.find((p) => p.id === ids.b).connected).toBe(false);
    const s2b = await client();
    expect((await emit(s2b, 'session:resume', { code, token })).ok).toBe(true);
    await settle();
    expect(s2b.last().myContacts).toHaveLength(1);
    expect(s2b.last().dms[ids.a]).toHaveLength(1);
    expect((await emit(await client(), 'session:resume', { code, token: 'bad' })).ok).toBe(false);

    // End investigation, answer, finish
    expect((await act(s2b, 'endEarly')).ok).toBe(false);
    expect((await act(s1, 'endEarly')).ok).toBe(true);
    expect((await act(s1, 'sheet:submit', { sheet: { [ids.a]: 59, [ids.b]: 7, [ids.c]: 34 } })).ok).toBe(true);
    expect((await act(s2b, 'sheet:submit', { sheet: { [ids.b]: 7, [ids.a]: 59 } })).ok).toBe(true);
    expect((await act(s3, 'sheet:submit', { sheet: { [ids.c]: 99 } })).ok).toBe(true);
    await settle();

    // Nothing secret appeared in ANY payload received by ANY client before results
    for (const log of [s1.log, s2.log, s3.log, s2b.log]) {
      for (const v of log.filter((x) => x.phase !== 'results')) {
        const keys = walkKeys(v);
        expect(keys).not.toContain('numbers');
        expect(v.results).toBeUndefined();
      }
    }
    const final = s3.last();
    expect(final.phase).toBe('results');
    expect(final.results.numbers).toEqual({ [ids.a]: 59, [ids.b]: 7, [ids.c]: 34 });
    expect(final.results.score.winners).toEqual([ids.a]);

    // Rematch is host only and starts clean
    expect((await act(s2b, 'rematch')).ok).toBe(false);
    expect((await act(s1, 'rematch')).ok).toBe(true);
    await settle();
    expect(s3.last().phase).toBe('lobby');
    expect(s3.last().results).toBeUndefined();
  });

  it('rejects joining a game that already started and oversized/invalid payloads', async () => {
    const [h, p, late] = await Promise.all([client(), client(), client()]);
    const { code } = await emit(h, 'room:create', { name: 'Host' });
    await emit(p, 'room:join', { code, name: 'Pat' });
    await act(h, 'start');
    expect((await emit(late, 'room:join', { code, name: 'Late' })).error).toMatch(/already started/);
    expect((await act(h, 'sheet:save', { sheet: 'nope' })).ok).toBe(false);
    expect((await act(h, 'contact:enter', { room: 9, ticket: 'plus', withId: 'x' })).ok).toBe(false);
  });
});
