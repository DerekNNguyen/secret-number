// Pure rules for Secret Number. No I/O, no secrets, safe to import anywhere.
// Source of truth: the original Devil's Plan season 1 day 3 main match (see README "Rules").

export const MIN_NUMBER = 1;
export const MAX_NUMBER = 100;
export const TICKET_TYPES = ['plus', 'multiply', 'divide', 'zero'];

export const TICKET_INFO = {
  plus: { label: 'Plus', symbol: '+', blurb: 'The sum of both numbers. 20 or less shows as 3–20, 180 or more as 180–199.' },
  multiply: { label: 'Multiply', symbol: '×', blurb: 'The last digit of the product of both numbers.' },
  divide: { label: 'Divide', symbol: '÷', blurb: 'The larger number divided by the smaller, remainder dropped.' },
  zero: { label: 'Zero', symbol: '0', blurb: 'How many zero digits appear in the numbers strictly between the two.' },
};

export const SCORING = Object.freeze({
  ownRight: 5,
  ownWrong: -5,
  otherRight: 1,
  otherWrong: -1,
  allCorrectBonus: 5,
  perGuesser: -1,
});

export function countZerosBetween(a, b) {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  let zeros = 0;
  for (let x = lo + 1; x < hi; x++) for (const ch of String(x)) if (ch === '0') zeros++;
  return zeros;
}

/** Clue produced when two players contact with the same ticket type. */
export function computeClue(type, a, b) {
  switch (type) {
    case 'plus': {
      const sum = a + b;
      if (sum <= 20) return { kind: 'range', lo: 3, hi: 20 };
      if (sum >= 180) return { kind: 'range', lo: 180, hi: 199 };
      return { kind: 'value', value: sum };
    }
    case 'multiply':
      return { kind: 'value', value: (a * b) % 10 };
    case 'divide':
      return { kind: 'value', value: Math.floor(Math.max(a, b) / Math.min(a, b)) };
    case 'zero':
      return { kind: 'value', value: countZerosBetween(a, b) };
    default:
      throw new Error(`Unknown ticket type: ${type}`);
  }
}

export function clueText(clue) {
  return clue.kind === 'range' ? `${clue.lo}–${clue.hi}` : String(clue.value);
}

/** Assigns distinct numbers 1..100 using a partial Fisher–Yates shuffle. randInt(max) -> [0, max). */
export function assignNumbers(ids, randInt) {
  const pool = Array.from({ length: MAX_NUMBER - MIN_NUMBER + 1 }, (_, i) => i + MIN_NUMBER);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return Object.fromEntries(ids.map((id, i) => [id, pool[i]]));
}

export function isValidGuess(v) {
  return Number.isInteger(v) && v >= MIN_NUMBER && v <= MAX_NUMBER;
}

/**
 * Scores one finished game. Scores are per-game points only (no pieces, nothing carries over).
 * sheets[guesserId][targetId] = guess (missing = blank).
 */
export function scoreGame({ numbers, sheets = {}, extraSets = {}, extraSetCost = 1 }) {
  const ids = Object.keys(numbers);
  const rows = {};
  for (const id of ids) {
    const sheet = sheets[id] || {};
    const ownGuess = sheet[id];
    const own = ownGuess == null ? 0 : ownGuess === numbers[id] ? SCORING.ownRight : SCORING.ownWrong;
    let others = 0;
    let everythingRight = ownGuess === numbers[id];
    for (const other of ids) {
      if (other === id) continue;
      const g = sheet[other];
      if (g == null) {
        everythingRight = false;
      } else if (g === numbers[other]) {
        others += SCORING.otherRight;
      } else {
        others += SCORING.otherWrong;
        everythingRight = false;
      }
    }
    const bonus = everythingRight ? SCORING.allCorrectBonus : 0;
    let guessedBy = 0;
    for (const k of ids) if (k !== id && sheets[k]?.[id] === numbers[id]) guessedBy++;
    const guessedByPenalty = guessedBy * SCORING.perGuesser;
    const tickets = extraSets[id] ? -extraSetCost : 0;
    rows[id] = { own, others, bonus, guessedBy, guessedByPenalty, tickets, total: own + others + bonus + guessedByPenalty + tickets };
  }
  const ordered = ids.map((id) => ({ id, total: rows[id].total })).sort((a, b) => b.total - a.total);
  let lastTotal = null;
  let lastRank = 0;
  const ranking = ordered.map((r, i) => {
    if (r.total !== lastTotal) { lastRank = i + 1; lastTotal = r.total; }
    return { id: r.id, rank: lastRank, total: r.total };
  });
  return { rows, ranking, winners: ranking.filter((r) => r.rank === 1).map((r) => r.id) };
}
