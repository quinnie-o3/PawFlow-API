import { ConflictException, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { Provider } from '../../providers/entities/provider.entity';
import { assertCurrentStatus, findLockedById } from './state-transition.util';

describe('findLockedById', () => {
  const setup = (row: object | null) => {
    const builder = {
      setLock: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(row),
    };
    const repository = { createQueryBuilder: jest.fn().mockReturnValue(builder) };
    const manager = { getRepository: jest.fn().mockReturnValue(repository) };

    return { builder, repository, manager: manager as unknown as EntityManager, raw: manager };
  };

  it('locks the row FOR UPDATE and binds <alias>Id', async () => {
    const row = { id: '10' };
    const { builder, repository, manager, raw } = setup(row);

    await expect(
      findLockedById(manager, Provider, 'provider', '10', 'Provider not found'),
    ).resolves.toBe(row);

    expect(raw.getRepository).toHaveBeenCalledWith(Provider);
    expect(repository.createQueryBuilder).toHaveBeenCalledWith('provider');
    expect(builder.setLock).toHaveBeenCalledWith('pessimistic_write');
    expect(builder.where).toHaveBeenCalledWith('provider.id = :providerId', {
      providerId: '10',
    });
  });

  it('throws 404 with the given message when the row is missing', async () => {
    const { manager } = setup(null);

    await expect(
      findLockedById(manager, Provider, 'provider', '10', 'Provider not found'),
    ).rejects.toThrow(new NotFoundException('Provider not found'));
  });
});

describe('assertCurrentStatus', () => {
  it('passes when the status matches', () => {
    expect(() => assertCurrentStatus('PENDING', 'PENDING', 'x')).not.toThrow();
  });

  it('throws 409 with the given message otherwise', () => {
    expect(() =>
      assertCurrentStatus('APPROVED', 'PENDING', 'Provider must be PENDING to approve'),
    ).toThrow(new ConflictException('Provider must be PENDING to approve'));
  });
});
