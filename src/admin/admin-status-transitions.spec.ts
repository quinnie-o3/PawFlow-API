import { ConflictException, NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';

import { Complaint } from '../complaints/entities/complaint.entity';
import { PetType } from '../pets/entities/pet-type.entity';
import { Provider } from '../providers/entities/provider.entity';
import { ServiceCategory } from '../services/entities/service-category.entity';
import { AdminActivityLogService } from './admin-activity-log.service';
import { AdminMasterDataService } from './admin-master-data.service';
import { AdminService } from './admin.service';

type Row = { id: string } & Record<string, unknown>;

/**
 * In-memory tables behind a transaction manager. Query builders resolve the
 * row by the `<alias>Id` parameter of `where`, as every admin lookup binds it.
 */
function createHarness(tables: Map<unknown, Map<string, Row>>) {
  const writes: string[] = [];
  const locks: string[] = [];
  const record = jest.fn((_manager: unknown, entry: { action: string }) => {
    writes.push(`record:${entry.action}`);
    return Promise.resolve();
  });

  const repositoryFor = (entity: unknown) => {
    const table = tables.get(entity)!;

    return {
      createQueryBuilder: jest.fn((alias: string) => {
        let id: string | undefined;
        const builder: Record<string, jest.Mock> = {};
        const self = () => builder;

        Object.assign(builder, {
          setLock: jest.fn((mode: string) => (locks.push(`${alias}:${mode}`), builder)),
          select: jest.fn(self),
          innerJoinAndSelect: jest.fn(self),
          leftJoin: jest.fn(self),
          where: jest.fn((_sql: string, params: Record<string, string>) => {
            id = params[`${alias}Id`];
            return builder;
          }),
          getOne: jest.fn(() =>
            Promise.resolve(id && table.has(id) ? { ...table.get(id)! } : null),
          ),
          getOneOrFail: jest.fn(() => Promise.resolve({ ...table.get(id!)! })),
        });

        return builder;
      }),
      save: jest.fn((value: Row) => {
        writes.push(`save:${value.id}`);
        table.set(value.id, { ...value });
        return Promise.resolve(value);
      }),
    };
  };

  const repositories = new Map([...tables.keys()].map((e) => [e, repositoryFor(e)]));
  const manager = { getRepository: (entity: unknown) => repositories.get(entity) };
  const dataSource = {
    transaction: jest.fn((work: (m: typeof manager) => unknown) => work(manager)),
  } as unknown as DataSource;
  const activityLog = { record } as unknown as AdminActivityLogService;

  return { dataSource, activityLog, record, writes, locks };
}

const ADMIN = '1';

describe('Admin status transitions (characterization)', () => {
  describe('provider approval lifecycle', () => {
    const provider = (approvalStatus: string): Row => ({
      id: '10',
      approvalStatus,
      businessName: 'Paws',
      owner: { id: '50', fullName: 'Owner', email: 'o@x.vn', phone: null, role: 'PROVIDER_OWNER', status: 'ACTIVE' },
    });
    const setup = (approvalStatus: string) => {
      const h = createHarness(new Map([[Provider, new Map([['10', provider(approvalStatus)]])]]));
      return { ...h, service: new AdminService(h.dataSource, h.activityLog) };
    };

    it.each([
      ['approveProvider', 'PENDING', 'APPROVED', 'PROVIDER_APPROVED'],
      ['rejectProvider', 'PENDING', 'REJECTED', 'PROVIDER_REJECTED'],
      ['suspendProvider', 'APPROVED', 'SUSPENDED', 'PROVIDER_SUSPENDED'],
      ['reactivateProvider', 'SUSPENDED', 'APPROVED', 'PROVIDER_REACTIVATED'],
    ] as const)('%s: %s -> %s, locked, audited as %s', async (method, from, to, action) => {
      const h = setup(from);

      await expect(h.service[method](ADMIN, '10')).resolves.toMatchObject({
        id: '10',
        approvalStatus: to,
      });
      expect(h.locks).toEqual(['provider:pessimistic_write']);
      expect(h.writes).toEqual(['save:10', `record:${action}`]);
      expect(h.record).toHaveBeenCalledWith(expect.anything(), {
        adminUserId: ADMIN,
        action,
        targetType: 'PROVIDER',
        targetId: '10',
        metadata: { fromStatus: from, toStatus: to },
      });
    });

    it.each([
      ['approveProvider', 'APPROVED', 'Provider must be PENDING to approve'],
      ['rejectProvider', 'SUSPENDED', 'Provider must be PENDING to reject'],
      ['suspendProvider', 'PENDING', 'Provider must be APPROVED to suspend'],
      ['reactivateProvider', 'APPROVED', 'Provider must be SUSPENDED to reactivate'],
    ] as const)('%s from %s -> 409 "%s", nothing written', async (method, from, message) => {
      const h = setup(from);

      await expect(h.service[method](ADMIN, '10')).rejects.toThrow(
        new ConflictException(message),
      );
      expect(h.writes).toEqual([]);
    });

    it('missing provider -> 404 "Provider not found", nothing written', async () => {
      const h = setup('PENDING');

      await expect(h.service.approveProvider(ADMIN, '99')).rejects.toThrow(
        new NotFoundException('Provider not found'),
      );
      expect(h.writes).toEqual([]);
    });
  });

  describe('complaint lifecycle', () => {
    const complaint = (status: string, adminNote: string | null = null): Row => ({
      id: '30',
      bookingId: '20',
      createdBy: '7',
      reason: 'late',
      status,
      adminNote,
      resolvedBy: status === 'RESOLVED' ? ADMIN : null,
      resolvedAt: null,
    });
    const setup = (status: string, adminNote: string | null = null) => {
      const h = createHarness(new Map([[Complaint, new Map([['30', complaint(status, adminNote)]])]]));
      return { ...h, service: new AdminService(h.dataSource, h.activityLog) };
    };

    it('markComplaintInReview: OPEN -> IN_REVIEW, clears resolution, records note change', async () => {
      const h = setup('OPEN');

      const result = await h.service.markComplaintInReview(ADMIN, '30', { adminNote: 'checking' });

      expect(result).toMatchObject({
        status: 'IN_REVIEW',
        adminNote: 'checking',
        resolvedBy: null,
        resolvedAt: null,
      });
      expect(h.locks).toEqual(['complaint:pessimistic_write']);
      expect(h.record).toHaveBeenCalledWith(expect.anything(), {
        adminUserId: ADMIN,
        action: 'COMPLAINT_MARKED_IN_REVIEW',
        targetType: 'COMPLAINT',
        targetId: '30',
        metadata: { fromStatus: 'OPEN', toStatus: 'IN_REVIEW', adminNoteChanged: true },
      });
    });

    it.each([
      ['resolveComplaint', 'RESOLVED', 'COMPLAINT_RESOLVED'],
      ['rejectComplaint', 'REJECTED', 'COMPLAINT_REJECTED'],
    ] as const)('%s: IN_REVIEW -> %s, stamps the resolver, keeps an unchanged note', async (method, to, action) => {
      const h = setup('IN_REVIEW', 'same');

      const result = await h.service[method](ADMIN, '30', { adminNote: 'same' });

      expect(result).toMatchObject({ status: to, resolvedBy: ADMIN, adminNote: 'same' });
      expect(result.resolvedAt).toBeInstanceOf(Date);
      expect(h.record).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          action,
          metadata: { fromStatus: 'IN_REVIEW', toStatus: to, adminNoteChanged: false },
        }),
      );
    });

    it('wrong status -> 409 "Complaint must be IN_REVIEW for this action", nothing written', async () => {
      const h = setup('OPEN');

      await expect(h.service.resolveComplaint(ADMIN, '30', {})).rejects.toThrow(
        new ConflictException('Complaint must be IN_REVIEW for this action'),
      );
      expect(h.writes).toEqual([]);
    });

    it('missing complaint -> 404 "Complaint not found"', async () => {
      const h = setup('OPEN');

      await expect(h.service.markComplaintInReview(ADMIN, '99', {})).rejects.toThrow(
        new NotFoundException('Complaint not found'),
      );
    });
  });

  describe('master data activation', () => {
    const setup = (status: string) => {
      const row = (id: string): Row => ({ id, name: 'X', description: null, status });
      const h = createHarness(
        new Map<unknown, Map<string, Row>>([
          [ServiceCategory, new Map([['2', row('2')]])],
          [PetType, new Map([['3', row('3')]])],
        ]),
      );
      return { ...h, service: new AdminMasterDataService(h.dataSource, h.activityLog) };
    };

    it.each([
      ['activateServiceCategory', '2', 'INACTIVE', 'ACTIVE', 'SERVICE_CATEGORY_ACTIVATED', 'SERVICE_CATEGORY', 'category'],
      ['deactivateServiceCategory', '2', 'ACTIVE', 'INACTIVE', 'SERVICE_CATEGORY_DEACTIVATED', 'SERVICE_CATEGORY', 'category'],
      ['activatePetType', '3', 'INACTIVE', 'ACTIVE', 'PET_TYPE_ACTIVATED', 'PET_TYPE', 'petType'],
      ['deactivatePetType', '3', 'ACTIVE', 'INACTIVE', 'PET_TYPE_DEACTIVATED', 'PET_TYPE', 'petType'],
    ] as const)('%s: %s -> %s, audited as %s', async (method, id, from, to, action, targetType, alias) => {
      const h = setup(from);

      await expect(h.service[method](ADMIN, id)).resolves.toMatchObject({ id, status: to });
      expect(h.locks).toEqual([`${alias}:pessimistic_write`]);
      expect(h.writes).toEqual([`save:${id}`, `record:${action}`]);
      expect(h.record).toHaveBeenCalledWith(expect.anything(), {
        adminUserId: ADMIN,
        action,
        targetType,
        targetId: id,
        metadata: { fromStatus: from, toStatus: to },
      });
    });

    it.each([
      ['activateServiceCategory', '2', 'Service category must be INACTIVE for this action'],
      ['deactivatePetType', '3', 'Pet type must be ACTIVE for this action'],
    ] as const)('%s in the wrong status -> 409 "%s"', async (method, id, message) => {
      const h = setup(method.startsWith('activate') ? 'ACTIVE' : 'INACTIVE');

      await expect(h.service[method](ADMIN, id)).rejects.toThrow(new ConflictException(message));
      expect(h.writes).toEqual([]);
    });

    it.each([
      ['deactivateServiceCategory', 'Service category not found'],
      ['deactivatePetType', 'Pet type not found'],
    ] as const)('%s on a missing row -> 404 "%s"', async (method, message) => {
      const h = setup('ACTIVE');

      await expect(h.service[method](ADMIN, '99')).rejects.toThrow(new NotFoundException(message));
      expect(h.writes).toEqual([]);
    });
  });
});
