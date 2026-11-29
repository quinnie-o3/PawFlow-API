import { ConflictException, NotFoundException } from '@nestjs/common';
import type { EntityManager, EntityTarget, ObjectLiteral } from 'typeorm';

/**
 * Building blocks for "lock a row, check its state, change it" operations
 * (admin moderation, master-data activation, complaint handling).
 */

/**
 * Loads a row by primary key `FOR UPDATE` inside the caller's transaction,
 * so concurrent transitions on the same row serialize. 404 when missing.
 *
 * Renders `WHERE <alias>.id = :<alias>Id`, e.g. alias `provider` binds
 * `providerId`.
 */
export async function findLockedById<Entity extends ObjectLiteral>(
  manager: EntityManager,
  entity: EntityTarget<Entity>,
  alias: string,
  id: string,
  notFoundMessage: string,
): Promise<Entity> {
  const param = `${alias}Id`;
  const row = await manager
    .getRepository(entity)
    .createQueryBuilder(alias)
    .setLock('pessimistic_write')
    .where(`${alias}.id = :${param}`, { [param]: id })
    .getOne();

  if (!row) {
    throw new NotFoundException(notFoundMessage);
  }

  return row;
}

/** 409 with `message` unless the row is currently in `expected`. */
export function assertCurrentStatus<Status>(
  current: Status,
  expected: Status,
  message: string,
): void {
  if (current !== expected) {
    throw new ConflictException(message);
  }
}
