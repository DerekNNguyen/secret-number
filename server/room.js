import crypto from 'node:crypto';
import { TICKET_TYPES, assignNumbers, computeClue, isValidGuess, scoreGame } from '../shared/rules.js';

export class GameError extends Error {}
const fail = (msg) => { throw new GameError(msg); };

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const CONTACT_ROOMS = 2;
export const DEFAULT_SETTINGS = Object.freeze({
  durationMin: 25,
  answerSec: 150,
  extraSetCost: 1,
  allowExtraSet: true,
  allowTransfers: true,
});
const WAIT_MS = 90_000;
const LOBBY_GRACE_MS = 30_000;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function makeCode(randInt = crypto.randomInt) {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_ALPHABET[randInt(CODE_ALPHABET.length)];
  return s;
}

const clampInt = (v, lo, hi, name) => {
  if (!Number.isInteger(v) || v < lo || v > hi) fail(`${name} must be a whole number from ${lo} to ${hi}.`);
  return v;
};

export class Room {
  constructor(code, { now = Date.now, randInt = crypto.randomInt } = {}) {
    this.code = code;
    this.now = now;
    this.randInt = randInt;
    this.settings = { ...DEFAULT_SETTINGS };
    this.players = new Map();
    this.hostId = null;
    this.gameNo = 0;
    this.lastActive = now();
    this.resetGame();
  }

  resetGame() {
    this.phase = 'lobby';
    this.numbers = null; // PRIVATE: never leaves the server before results
    this.tickets = {};
    this.extra = {};
    this.contacts = [];
    this.waiting = Array(CONTACT_ROOMS).fill(null);
    this.dms = new Map();
    this.sheets = {};
    this.submitted = new Set();
    this.notices = {};
    this.deadline = null;
    this.results = null;
    this.seq = 0;
  }

  touch() { this.lastActive = this.now(); }
  player(pid) { return this.players.get(pid) ?? fail('Unknown player.'); }
  isHost(pid) { return pid === this.hostId; }
  requirePhase(...phases) { if (!phases.includes(this.phase)) fail('That action is not available right now.'); }

  // ---------- membership ----------
  addPlayer(rawName) {
    this.requirePhase('lobby');
    const name = String(rawName ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (!name) fail('Enter a name.');
    if (this.players.size >= MAX_PLAYERS) fail('This room is full.');
    if ([...this.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase())) fail('That name is taken in this room.');
    const p = {
      id: crypto.randomBytes(4).toString('hex'),
      token: crypto.randomBytes(24).toString('hex'),
      name,
      connected: true,
      socketId: null,
      lastSeen: this.now(),
    };
    this.players.set(p.id, p);
    if (!this.hostId) this.hostId = p.id;
    this.touch();
    return p;
  }

  findByToken(token) {
    for (const p of this.players.values()) if (p.token === token) return p;
    return null;
  }

  setConnected(pid, connected) {
    const p = this.players.get(pid);
    if (!p) return;
    p.connected = connected;
    p.lastSeen = this.now();
    this.touch();
  }

  leave(pid) {
    if (this.phase === 'lobby') this.removePlayer(pid);
    else this.setConnected(pid, false);
  }

  removePlayer(pid) {
    this.players.delete(pid);
    if (this.hostId === pid) this.hostId = [...this.players.keys()][0] ?? null;
  }

  updateSettings(pid, s = {}) {
    this.requirePhase('lobby');
    if (!this.isHost(pid)) fail('Only the host can change settings.');
    const next = {
      durationMin: clampInt(s.durationMin, 5, 120, 'Investigation time (minutes)'),
      answerSec: clampInt(s.answerSec, 60, 600, 'Answer time (seconds)'),
      extraSetCost: clampInt(s.extraSetCost, 0, 5, 'Extra set cost'),
      allowExtraSet: Boolean(s.allowExtraSet),
      allowTransfers: Boolean(s.allowTransfers),
    };
    this.settings = next;
    this.touch();
  }

  // ---------- game flow ----------
  start(pid) {
    this.requirePhase('lobby');
    if (!this.isHost(pid)) fail('Only the host can start the game.');
    if (this.players.size < MIN_PLAYERS) fail(`At least ${MIN_PLAYERS} players are needed.`);
    const ids = [...this.players.keys()];
    this.numbers = assignNumbers(ids, this.randInt);
    for (const id of ids) {
      this.tickets[id] = Object.fromEntries(TICKET_TYPES.map((t) => [t, 1]));
      this.extra[id] = false;
      this.sheets[id] = {};
      this.notices[id] = [];
    }
    this.gameNo += 1;
    this.phase = 'investigation';
    this.deadline = this.now() + this.settings.durationMin * 60_000;
    this.touch();
  }

  /** Test-only hook. Not reachable from any socket action. */
  _debugSetNumbers(numbers) { this.numbers = { ...numbers }; }

  endInvestigation(pid) {
    this.requirePhase('investigation');
    if (!this.isHost(pid)) fail('Only the host can end the investigation early.');
    this.beginAnswering();
  }

  beginAnswering() {
    this.phase = 'answering';
    this.waiting = Array(CONTACT_ROOMS).fill(null);
    this.deadline = this.now() + this.settings.answerSec * 1000;
  }

  finish() {
    const ids = [...this.players.keys()];
    const sheets = Object.fromEntries(ids.map((id) => [id, this.sheets[id] || {}]));
    const score = scoreGame({ numbers: this.numbers, sheets, extraSets: this.extra, extraSetCost: this.settings.extraSetCost });
    this.results = {
      numbers: { ...this.numbers },
      sheets,
      score,
      contacts: this.contacts.map((c) => ({ id: c.id, a: c.a, b: c.b, room: c.room, type: c.type, clue: c.clue, at: c.at })),
    };
    this.phase = 'results';
    this.deadline = null;
  }

  rematch(pid) {
    this.requirePhase('results');
    if (!this.isHost(pid)) fail('Only the host can start another game.');
    this.resetGame();
    for (const [id, p] of this.players) if (!p.connected) this.removePlayer(id);
    this.touch();
  }

  /** Advances timers. Returns true when anything changed. */
  tick() {
    const t = this.now();
    let changed = false;
    this.waiting.forEach((w, i) => {
      if (w && t - w.at > WAIT_MS) { this.waiting[i] = null; changed = true; }
    });
    if (this.phase === 'investigation' && t >= this.deadline) { this.beginAnswering(); changed = true; }
    else if (this.phase === 'answering' && t >= this.deadline) { this.finish(); changed = true; }
    else if (this.phase === 'lobby') {
      for (const p of [...this.players.values()]) {
        if (!p.connected && t - p.lastSeen > LOBBY_GRACE_MS) { this.removePlayer(p.id); changed = true; }
      }
    }
    return changed;
  }

  // ---------- tickets & contact ----------
  hasTicket(pid, type) { return (this.tickets[pid]?.[type] ?? 0) > 0; }

  enterContact(pid, { room, type, withId } = {}) {
    this.requirePhase('investigation');
    if (!TICKET_TYPES.includes(type)) fail('Choose a ticket type.');
    if (!Number.isInteger(room) || room < 0 || room >= CONTACT_ROOMS) fail('Unknown contact room.');
    if (!this.hasTicket(pid, type)) fail('You have no ticket of that type left.');
    if (this.waiting.some((w) => w?.pid === pid)) fail('You are already waiting in a contact room.');
    this.tick();
    const occupant = this.waiting[room];
    if (!occupant) {
      if (!withId || withId === pid || !this.players.has(withId)) fail('Choose who you are meeting.');
      this.waiting[room] = { pid, withId, type, at: this.now() };
      this.touch();
      return { status: 'waiting' };
    }
    if (occupant.withId !== pid) fail('That contact room is in use.');
    if (occupant.type !== type) fail('Contact failed: both players must submit the same ticket type. Agree on one and try again.');
    const clue = computeClue(type, this.numbers[occupant.pid], this.numbers[pid]);
    this.tickets[occupant.pid][type] -= 1;
    this.tickets[pid][type] -= 1;
    const contact = { id: ++this.seq, a: occupant.pid, b: pid, room, type, clue, at: this.now() };
    this.contacts.push(contact);
    this.waiting[room] = null;
    this.touch();
    return { status: 'resolved', id: contact.id };
  }

  leaveContact(pid) {
    this.waiting = this.waiting.map((w) => (w?.pid === pid ? null : w));
  }

  buyExtraSet(pid) {
    this.requirePhase('investigation');
    if (!this.settings.allowExtraSet) fail('Extra ticket sets are disabled in this game.');
    if (this.extra[pid]) fail('You already bought your extra set.');
    for (const t of TICKET_TYPES) this.tickets[pid][t] += 1;
    this.extra[pid] = true;
    this.notice(pid, `You bought an extra ticket set (−${this.settings.extraSetCost} point${this.settings.extraSetCost === 1 ? '' : 's'}).`);
    this.touch();
  }

  giveTicket(pid, { to, type } = {}) {
    this.requirePhase('investigation');
    if (!this.settings.allowTransfers) fail('Ticket transfers are disabled in this game.');
    if (!TICKET_TYPES.includes(type)) fail('Choose a ticket type.');
    if (!to || to === pid || !this.players.has(to)) fail('Choose another player.');
    if (!this.hasTicket(pid, type)) fail('You have no ticket of that type left.');
    this.tickets[pid][type] -= 1;
    this.tickets[to][type] += 1;
    this.notice(pid, `You gave a ${type} ticket to ${this.players.get(to).name}.`);
    this.notice(to, `${this.players.get(pid).name} gave you a ${type} ticket.`);
    this.touch();
  }

  notice(pid, text) {
    (this.notices[pid] ||= []).push({ at: this.now(), text });
  }

  // ---------- messaging ----------
  sendDm(pid, { to, text } = {}) {
    this.requirePhase('investigation', 'answering');
    if (!to || to === pid || !this.players.has(to)) fail('Choose another player.');
    const body = String(text ?? '').trim().slice(0, 400);
    if (!body) fail('Write a message first.');
    const key = [pid, to].sort().join('|');
    if (!this.dms.has(key)) this.dms.set(key, []);
    this.dms.get(key).push({ id: ++this.seq, from: pid, to, text: body, at: this.now() });
    this.touch();
  }

  // ---------- answer sheet ----------
  sanitizeSheet(input) {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) fail('Invalid answer sheet.');
    const out = {};
    for (const [id, v] of Object.entries(input)) {
      if (!this.players.has(id)) continue;
      if (v === null || v === '' || v === undefined) continue;
      if (!isValidGuess(v)) fail('Guesses must be whole numbers from 1 to 100.');
      out[id] = v;
    }
    return out;
  }

  saveSheet(pid, sheet) {
    this.requirePhase('investigation', 'answering');
    if (this.submitted.has(pid)) fail('You already submitted your answers.');
    this.sheets[pid] = this.sanitizeSheet(sheet);
    this.touch();
  }

  submitSheet(pid, sheet) {
    this.requirePhase('answering');
    if (this.submitted.has(pid)) fail('You already submitted your answers.');
    if (sheet !== undefined) this.sheets[pid] = this.sanitizeSheet(sheet);
    this.submitted.add(pid);
    if ([...this.players.keys()].every((id) => this.submitted.has(id))) this.finish();
    this.touch();
  }
}
