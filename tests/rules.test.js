import { describe, expect, it } from 'vitest';
import { assignNumbers, computeClue, countZerosBetween, scoreGame, clueText } from '../shared/rules.js';

// Contacts logged during the original broadcast (Devil's Plan S1 day 3): [numberA, numberB, ticket, shown result]
const BROADCAST_LOG = [
  [59, 7, 'plus', 66], [59, 7, 'multiply', 3], [59, 7, 'divide', 8],
  [59, 34, 'plus', 93], [59, 34, 'multiply', 6], [59, 34, 'divide', 1],
  [54, 84, 'plus', 138], [54, 84, 'multiply', 6], [54, 84, 'divide', 1], [54, 84, 'zero', 3],
  [42, 26, 'plus', 68], [42, 26, 'multiply', 2], [42, 26, 'divide', 1], [42, 26, 'zero', 2],
  [94, 16, 'plus', 110], [94, 16, 'multiply', 4], [94, 16, 'divide', 5], [94, 16, 'zero', 8],
];

describe('clue engine', () => {
  it.each(BROADCAST_LOG)('matches broadcast: %i & %i %s -> %i', (a, b, type, shown) => {
    expect(computeClue(type, a, b)).toEqual({ kind: 'value', value: shown });
    expect(computeClue(type, b, a)).toEqual({ kind: 'value', value: shown }); // order-independent
  });

  it('shows plus as a range at the extremes', () => {
    expect(computeClue('plus', 1, 2)).toEqual({ kind: 'range', lo: 3, hi: 20 });
    expect(computeClue('plus', 10, 10)).toEqual({ kind: 'range', lo: 3, hi: 20 });
    expect(computeClue('plus', 9, 11)).toEqual({ kind: 'range', lo: 3, hi: 20 });
    expect(computeClue('plus', 10, 11)).toEqual({ kind: 'value', value: 21 });
    expect(computeClue('plus', 79, 100)).toEqual({ kind: 'value', value: 179 });
    expect(computeClue('plus', 80, 100)).toEqual({ kind: 'range', lo: 180, hi: 199 });
    expect(computeClue('plus', 99, 100)).toEqual({ kind: 'range', lo: 180, hi: 199 });
    expect(clueText(computeClue('plus', 99, 100))).toBe('180–199');
  });

  it('counts zeros strictly between the numbers (rule-card example: 44 and 88 -> 4)', () => {
    expect(countZerosBetween(44, 88)).toBe(4);
    expect(countZerosBetween(88, 44)).toBe(4);
    expect(countZerosBetween(10, 20)).toBe(0); // 10 and 20 themselves are excluded
  });

  it('counts every zero digit between 1 and 100', () => {
    // 10,20,...,90 contribute one zero each; 100 is excluded (strictly between)
    expect(countZerosBetween(1, 100)).toBe(9);
  });

  it('divide drops the remainder and uses larger over smaller', () => {
    expect(computeClue('divide', 7, 59).value).toBe(8);
    expect(computeClue('divide', 1, 100).value).toBe(100);
    expect(computeClue('divide', 60, 61).value).toBe(1);
  });

  it('multiply returns the last digit', () => {
    expect(computeClue('multiply', 33, 22).value).toBe(6); // 726
    expect(computeClue('multiply', 10, 55).value).toBe(0);
  });
});

describe('number assignment', () => {
  it('assigns distinct numbers within 1..100', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
    let seed = 12345;
    const rand = (max) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % max; };
    const nums = Object.values(assignNumbers(ids, rand));
    expect(new Set(nums).size).toBe(12);
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...nums)).toBeLessThanOrEqual(100);
  });
});

describe('scoring (per-game points)', () => {
  const numbers = { A: 10, B: 20, C: 30 };
  it('applies own, other, bonus, guessed-by and extra-set rules', () => {
    const sheets = {
      A: { A: 10, B: 20, C: 30 }, // perfect: 5 + 2 + 5 bonus
      B: { B: 20, A: 10, C: 99 }, // 5 + (1 - 1)
      C: { C: 31 },               // wrong own, blanks elsewhere
    };
    const { rows, ranking, winners } = scoreGame({ numbers, sheets, extraSets: { B: true }, extraSetCost: 1 });
    expect(rows.A.total).toBe(5 + 2 + 5 - 1); // guessed by B
    expect(rows.B.total).toBe(5 + 0 + 0 - 1 - 1); // guessed by A, extra set
    expect(rows.C.total).toBe(-5 + 0 + 0 - 1); // guessed by A
    expect(rows.A.bonus).toBe(5);
    expect(rows.A.guessedBy).toBe(1);
    expect(winners).toEqual(['A']);
    expect(ranking.map((r) => r.id)).toEqual(['A', 'B', 'C']);
  });

  it('blank answers score zero and ties share a rank', () => {
    const { rows, ranking } = scoreGame({ numbers, sheets: {} });
    expect(Object.values(rows).every((r) => r.total === 0)).toBe(true);
    expect(ranking.every((r) => r.rank === 1)).toBe(true);
  });

  it('no bonus when any answer is blank', () => {
    const { rows } = scoreGame({ numbers, sheets: { A: { A: 10, B: 20 } } });
    expect(rows.A.bonus).toBe(0);
    expect(rows.A.total).toBe(5 + 1); // own + B; C left blank
  });
});
