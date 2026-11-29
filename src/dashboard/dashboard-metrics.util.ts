/**
 * Normalisation helpers for dashboard aggregates. PostgreSQL returns COUNT,
 * SUM and AVG as strings (bigint / numeric), and as null over an empty set.
 */

/** Converts an aggregate value to a number; missing or non-finite -> 0. */
export function toSafeNumber(
  value: string | number | null | undefined,
): number {
  const numberValue = Number(value ?? 0);

  return Number.isFinite(numberValue) ? numberValue : 0;
}

/**
 * Rounds to two decimals, halves upward. `Number.EPSILON` compensates for
 * binary floating-point drift, so 1.005 rounds to 1.01 instead of 1.00.
 */
export function roundToTwoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
