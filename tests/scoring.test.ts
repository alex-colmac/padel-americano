import { describe, expect, it } from 'vitest';
import { otherScore, validateScore } from '../src/domain/scoring';
import { formatDate } from '../src/domain/dates';

describe('score entry', () => {
  it('accepts scores that add up to the points per match', () => {
    expect(validateScore(15, 9, 24)).toEqual({ ok: true });
    expect(validateScore(12, 12, 24)).toEqual({ ok: true });
    expect(validateScore(21, 0, 21)).toEqual({ ok: true });
  });

  it('rejects totals that do not equal the points per match', () => {
    expect(validateScore(15, 10, 24).ok).toBe(false);
    expect(validateScore(10, 10, 21).ok).toBe(false);
    expect(validateScore(-1, 25, 24).ok).toBe(false);
    expect(validateScore(12.5, 11.5, 24).ok).toBe(false);
  });

  it('auto-fills the other side', () => {
    expect(otherScore(15, 24)).toBe(9);
    expect(otherScore(0, 32)).toBe(32);
    expect(otherScore(25, 24)).toBeNull();
    expect(otherScore(-3, 24)).toBeNull();
  });
});

describe('dates', () => {
  it('shows DD/MM/YYYY', () => expect(formatDate('2026-12-06')).toBe('06/12/2026'));
});
