import { ConflictException } from '@nestjs/common';

/** PostgreSQL SQLSTATE for a UNIQUE / exclusion-key violation. */
export const PG_UNIQUE_VIOLATION = '23505';

/**
 * True when `error` is a PostgreSQL unique violation.
 *
 * TypeORM's `QueryFailedError` copies the driver error's fields (including
 * `code`) onto itself and also keeps the original as `driverError`; both are
 * checked so raw driver errors and wrapped ones are recognised alike.
 */
export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const { code, driverError } = error as {
    code?: unknown;
    driverError?: { code?: unknown } | null;
  };

  return (code ?? driverError?.code) === PG_UNIQUE_VIOLATION;
}

/**
 * Maps a unique violation to `409 Conflict` with `message`; any other error is
 * returned unchanged. Intended for `catch` blocks where the database UNIQUE
 * constraint is the final guard against a race the service checks cannot see:
 *
 *   } catch (error) {
 *     throw toConflictIfUniqueViolation(error, 'Already exists');
 *   }
 */
export function toConflictIfUniqueViolation(
  error: unknown,
  message: string,
): unknown {
  return isUniqueViolation(error) ? new ConflictException(message) : error;
}
