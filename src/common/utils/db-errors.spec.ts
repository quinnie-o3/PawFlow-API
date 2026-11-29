import { ConflictException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

import {
  isUniqueViolation,
  PG_UNIQUE_VIOLATION,
  toConflictIfUniqueViolation,
} from './db-errors';

const driverError = (code: string) =>
  Object.assign(new Error('duplicate key value'), { code });

describe('isUniqueViolation', () => {
  it('recognises a raw driver error carrying code 23505', () => {
    expect(isUniqueViolation(driverError(PG_UNIQUE_VIOLATION))).toBe(true);
  });

  it('recognises a TypeORM QueryFailedError wrapping a 23505 driver error', () => {
    const error = new QueryFailedError('INSERT ...', [], driverError('23505'));

    expect(isUniqueViolation(error)).toBe(true);
  });

  it('falls back to driverError.code when the top-level code is absent', () => {
    expect(isUniqueViolation({ driverError: { code: '23505' } })).toBe(true);
  });

  it.each([
    ['another SQLSTATE', driverError('23503')],
    ['a wrapped non-unique error', new QueryFailedError('', [], driverError('40001'))],
    ['an error without a code', new Error('boom')],
    ['a null driverError', { driverError: null }],
    ['null', null],
    ['a string', '23505'],
    ['a numeric code', { code: 23505 }],
  ])('rejects %s', (_label, error) => {
    expect(isUniqueViolation(error)).toBe(false);
  });
});

describe('toConflictIfUniqueViolation', () => {
  it('maps a unique violation to 409 with the given message', () => {
    const mapped = toConflictIfUniqueViolation(
      driverError('23505'),
      'Already exists',
    );

    expect(mapped).toEqual(new ConflictException('Already exists'));
  });

  it('returns any other error unchanged', () => {
    const original = new Error('boom');

    expect(toConflictIfUniqueViolation(original, 'Already exists')).toBe(
      original,
    );
  });
});
