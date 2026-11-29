import { roundToTwoDecimals, toSafeNumber } from './dashboard-metrics.util';

describe('toSafeNumber', () => {
  it.each([
    ['a numeric string from COUNT/SUM', '42', 42],
    ['a decimal string from AVG', '4.5000000000000000', 4.5],
    ['a number', 7, 7],
    ['undefined (no row)', undefined, 0],
    ['null (aggregate over an empty set)', null, 0],
    ['a non-numeric string', 'abc', 0],
    ['Infinity', Infinity, 0],
  ])('converts %s', (_label, value, expected) => {
    expect(toSafeNumber(value)).toBe(expected);
  });
});

describe('roundToTwoDecimals', () => {
  it.each([
    [33.333333, 33.33],
    [66.666666, 66.67],
    [1.005, 1.01],
    [2.675, 2.68],
    [50, 50],
    [0, 0],
  ])('rounds %d to %d', (value, expected) => {
    expect(roundToTwoDecimals(value)).toBe(expected);
  });
});
