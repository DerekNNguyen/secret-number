import { beforeEach, describe, expect, it } from 'vitest';
import { GameError, Room } from '../server/room.js';
import { viewFor } from '../server/view.js';

let t;
const clock = () => t;
let room, a, b, c;

function setup(n = 3) {
  t = 1_000_000;
  room = new Room('TEST1', { now: clock });
  [a, b, c] = ['Ana', 'Ben', 'Cy'].slice(0, n).map((name) => room.addPlayer(name));
}
function startWith(numbers) {
  room.start(a.id);
  room._debugSetNumbers(numbers);
}
const nums = () => ({ [a.id]: 59, [b.id]: 7, [c.id]: 34 });

describe('lobby', () => {
  beforeEach(() => setup());
  it('rejects duplicate names, blank names, late joins and full rooms', () => {
    expect(() => room.addPlayer('ana')).toThrow(GameError);
    expect(() => room.addPlayer('   ')).toThrow(GameError);
    for (let i = 0; i < 9; i++) room.addPlayer(`P${i}`);
    expect(() => room.addPlayer('Overflow')).toThrow('full');
    room.start(a.id);
    expect(() => room.addPlayer('Late')).toThrow(GameError);
  });
  it('only the host can start / configure; needs 2+ players', () => {
    expect(() => room.start(b.id)).toThrow('host');
    expect(() => room.updateSettings(b.id, room.settings)).toThrow('host');
    expect(() => room.updateSettings(a.id, { ...room.settings, durationMin: 1 })).toThrow(GameError);
    const solo = new Room('SOLO', { now: clock });
    const p = solo.addPlayer('Solo');
    expect(() => solo.start(p.id)).toThrow('At least 2');
  });
  it('supports 2 to 12 players', () => {
    const two = new Room('TWO', { now: clock });
    const p1 = two.addPlayer('One'); two.addPlayer('Two');
    two.start(p1.id);
    expect(two.phase).toBe('investigation');
    expect(new Set(Object.values(two.numbers)).size).toBe(2);
  });
  it('transfers host when the host leaves the lobby', () => {
    room.leave(a.id);
    expect(room.hostId).toBe(b.id);
  });
});

describe('investigation: tickets and contact', () => {
  beforeEach(() => { setup(); startWith(nums()); });

  it('gives every player one set and distinct secret numbers', () => {
    for (const p of [a, b, c]) expect(room.tickets[p.id]).toEqual({ plus: 1, multiply: 1, divide: 1, zero: 1 });
  });

  it('resolves a matching contact, consuming one ticket each and showing both the clue', () => {
    expect(room.enterContact(a.id, { room: 0, type: 'plus', withId: b.id })).toEqual({ status: 'waiting' });
    expect(room.enterContact(b.id, { room: 0, type: 'plus' }).status).toBe('resolved');
    expect(room.tickets[a.id].plus).toBe(0);
    expect(room.tickets[b.id].plus).toBe(0);
    expect(room.tickets[c.id].plus).toBe(1);
    for (const p of [a, b]) {
      const v = viewFor(room, p.id);
      expect(v.myContacts).toHaveLength(1);
      expect(v.myContacts[0].clue).toEqual({ kind: 'value', value: 66 });
    }
    expect(viewFor(room, c.id).myContacts).toHaveLength(0);
    expect(viewFor(room, c.id).activity).toEqual([expect.objectContaining({ a: a.id, b: b.id })]);
  });

  it('cannot reuse a ticket type', () => {
    room.enterContact(a.id, { room: 0, type: 'plus', withId: b.id });
    room.enterContact(b.id, { room: 0, type: 'plus' });
    expect(() => room.enterContact(a.id, { room: 1, type: 'plus', withId: c.id })).toThrow('no ticket');
  });

  it('rejects mismatched tickets without consuming anything', () => {
    room.enterContact(a.id, { room: 0, type: 'plus', withId: b.id });
    expect(() => room.enterContact(b.id, { room: 0, type: 'zero' })).toThrow('same ticket type');
    expect(room.tickets[a.id].plus).toBe(1);
    expect(room.tickets[b.id].zero).toBe(1);
  });

  it('keeps a room reserved for the invited player and enforces capacity', () => {
    room.enterContact(a.id, { room: 0, type: 'plus', withId: b.id });
    expect(() => room.enterContact(c.id, { room: 0, type: 'plus' })).toThrow('in use');
    expect(() => room.enterContact(a.id, { room: 1, type: 'zero', withId: c.id })).toThrow('already waiting');
    room.enterContact(c.id, { room: 1, type: 'zero', withId: b.id });
    expect(room.waiting.filter(Boolean)).toHaveLength(2);
  });

  it('frees stale waiting rooms and lets players leave', () => {
    room.enterContact(a.id, { room: 0, type: 'plus', withId: b.id });
    t += 91_000;
    room.tick();
    expect(room.waiting[0]).toBeNull();
    room.enterContact(a.id, { room: 0, type: 'plus', withId: b.id });
    room.leaveContact(a.id);
    expect(room.waiting[0]).toBeNull();
  });

  it('extra set can be bought once, and costs points at scoring', () => {
    room.buyExtraSet(a.id);
    expect(room.tickets[a.id]).toEqual({ plus: 2, multiply: 2, divide: 2, zero: 2 });
    expect(() => room.buyExtraSet(a.id)).toThrow('already');
    room.beginAnswering();
    room.finish();
    expect(room.results.score.rows[a.id].tickets).toBe(-1);
    expect(room.results.score.rows[b.id].tickets).toBe(0);
  });

  it('allows transfers only when enabled', () => {
    room.giveTicket(a.id, { to: b.id, type: 'zero' });
    expect(room.tickets[a.id].zero).toBe(0);
    expect(room.tickets[b.id].zero).toBe(2);
    expect(() => room.giveTicket(a.id, { to: b.id, type: 'zero' })).toThrow('no ticket');
  });

  it('contact actions are unavailable in other phases', () => {
    room.beginAnswering();
    expect(() => room.enterContact(a.id, { room: 0, type: 'plus', withId: b.id })).toThrow(GameError);
    expect(() => room.buyExtraSet(a.id)).toThrow(GameError);
  });
});

describe('private messaging', () => {
  beforeEach(() => { setup(); startWith(nums()); });
  it('is visible only to sender and recipient', () => {
    room.sendDm(a.id, { to: b.id, text: 'my plan is secret' });
    expect(JSON.stringify(viewFor(room, a.id))).toContain('my plan is secret');
    expect(JSON.stringify(viewFor(room, b.id))).toContain('my plan is secret');
    expect(JSON.stringify(viewFor(room, c.id))).not.toContain('my plan is secret');
    expect(viewFor(room, b.id).dms[a.id]).toHaveLength(1);
  });
  it('validates recipients and content', () => {
    expect(() => room.sendDm(a.id, { to: a.id, text: 'hi' })).toThrow(GameError);
    expect(() => room.sendDm(a.id, { to: b.id, text: '  ' })).toThrow(GameError);
    expect(() => room.sendDm(a.id, { to: 'nope', text: 'hi' })).toThrow(GameError);
  });
});

describe('secrecy of the projected view', () => {
  beforeEach(() => { setup(); startWith(nums()); });
  const ALLOWED_TOP = new Set(['code','phase','gameNo','serverTime','deadline','you','hostId','limits','settings','players','tickets','boughtExtra','sheet','submitted','notices','dms','contactRooms','myContacts','activity','results']);
  const walkKeys = (o, out = []) => {
    if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { out.push(k); walkKeys(v, out); }
    return out;
  };
  it('never exposes numbers/secrets/results before the game ends, and only whitelisted fields', () => {
    for (const phase of ['investigation', 'answering']) {
      if (phase === 'answering') room.beginAnswering();
      for (const p of [a, b, c]) {
        const v = viewFor(room, p.id);
        expect(Object.keys(v).every((k) => ALLOWED_TOP.has(k))).toBe(true);
        expect(v.results).toBeUndefined();
        const keys = walkKeys(v);
        expect(keys).not.toContain('numbers');
        expect(keys.some((k) => /secret|number/i.test(k))).toBe(false);
        expect(Object.keys(v.sheet)).toEqual([]);
      }
    }
  });
  it("does not leak other players' sheets, tickets or contact details", () => {
    room.saveSheet(a.id, { [b.id]: 12 });
    expect(viewFor(room, b.id).sheet).toEqual({});
    expect(JSON.stringify(viewFor(room, b.id))).not.toContain(`"${b.id}":12`);
    room.enterContact(a.id, { room: 0, type: 'plus', withId: b.id });
    room.enterContact(b.id, { room: 0, type: 'plus' });
    const cv = viewFor(room, c.id);
    expect(JSON.stringify(cv)).not.toContain('"clue"');
    expect(cv.tickets).toEqual({ plus: 1, multiply: 1, divide: 1, zero: 1 });
  });
  it('reveals numbers only in the results phase', () => {
    room.beginAnswering();
    room.finish();
    const v = viewFor(room, c.id);
    expect(v.results.numbers).toEqual(nums());
  });
});

describe('answer sheets and game end', () => {
  beforeEach(() => { setup(); startWith(nums()); });

  it('validates guesses and ignores unknown players', () => {
    expect(() => room.saveSheet(a.id, { [b.id]: 0 })).toThrow('1 to 100');
    expect(() => room.saveSheet(a.id, { [b.id]: 101 })).toThrow(GameError);
    expect(() => room.saveSheet(a.id, { [b.id]: 1.5 })).toThrow(GameError);
    expect(() => room.saveSheet(a.id, { [b.id]: '7' })).toThrow(GameError);
    room.saveSheet(a.id, { [b.id]: 7, ghost: 3, [c.id]: null });
    expect(room.sheets[a.id]).toEqual({ [b.id]: 7 });
  });

  it('moves from investigation to answering on the deadline, then results', () => {
    t += room.settings.durationMin * 60_000;
    expect(room.tick()).toBe(true);
    expect(room.phase).toBe('answering');
    t += room.settings.answerSec * 1000;
    room.tick();
    expect(room.phase).toBe('results');
  });

  it('host can end investigation early; others cannot', () => {
    expect(() => room.endInvestigation(b.id)).toThrow('host');
    room.endInvestigation(a.id);
    expect(room.phase).toBe('answering');
  });

  it('ends once everyone submits, scoring drafts for players who never submitted', () => {
    room.saveSheet(c.id, { [c.id]: 34 }); // draft only, c disconnects
    room.beginAnswering();
    room.setConnected(c.id, false);
    room.submitSheet(a.id, { [a.id]: 59, [b.id]: 7, [c.id]: 34 });
    expect(room.phase).toBe('answering');
    expect(() => room.submitSheet(a.id, {})).toThrow('already');
    room.submitSheet(b.id, { [b.id]: 7 });
    expect(room.phase).toBe('answering');
    t += room.settings.answerSec * 1000;
    room.tick();
    expect(room.phase).toBe('results');
    const rows = room.results.score.rows;
    expect(rows[a.id].bonus).toBe(5);
    expect(rows[c.id].own).toBe(5); // draft counted
    expect(room.results.score.winners).toEqual([a.id]);
  });

  it('rematch resets the game with fresh, independent scoring', () => {
    room.beginAnswering();
    room.finish();
    expect(() => room.rematch(b.id)).toThrow('host');
    room.rematch(a.id);
    expect(room.phase).toBe('lobby');
    expect(room.results).toBeNull();
    expect(room.numbers).toBeNull();
    room.start(a.id);
    expect(room.gameNo).toBe(2);
    expect(room.contacts).toHaveLength(0);
  });
});
