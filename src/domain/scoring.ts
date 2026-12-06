export type ScoreCheck = { ok: true } | { ok: false; error: string };

const isWhole = (n: number) => Number.isInteger(n) && n >= 0;

/** Both scores must be whole numbers that add up exactly to the event's points per match. */
export function validateScore(a: number, b: number, pointsPerMatch: number): ScoreCheck {
  if (!isWhole(a) || !isWhole(b)) return { ok: false, error: 'Scores must be whole numbers.' };
  if (a + b !== pointsPerMatch) {
    return { ok: false, error: `Scores must add up to ${pointsPerMatch} (currently ${a + b}).` };
  }
  return { ok: true };
}

/** Given one side's score, the other side's score, or null if the entry is out of range. */
export function otherScore(entered: number, pointsPerMatch: number): number | null {
  if (!isWhole(entered) || entered > pointsPerMatch) return null;
  return pointsPerMatch - entered;
}
