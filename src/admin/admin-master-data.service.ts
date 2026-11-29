import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityTarget } from 'typeorm';

import { toConflictIfUniqueViolation } from '../common/utils/db-errors';
import {
  assertCurrentStatus,
  findLockedById,
} from '../common/utils/state-transition.util';
import { PetType } from '../pets/entities/pet-type.entity';
import { ServiceCategory } from '../services/entities/service-category.entity';
import {
  type AdminActivityAction,
  type AdminActivityTargetType,
} from './admin-activity-log.constants';
import { AdminActivityLogService } from './admin-activity-log.service';
import { CreateAdminPetTypeDto } from './dto/create-admin-pet-type.dto';
import { CreateAdminServiceCategoryDto } from './dto/create-admin-service-category.dto';
import {
  AdminMasterDataQueryDto,
  MasterDataStatus,
} from './dto/admin-master-data-query.dto';
import { UpdateAdminPetTypeDto } from './dto/update-admin-pet-type.dto';
import { UpdateAdminServiceCategoryDto } from './dto/update-admin-service-category.dto';

function toServiceCategoryResponse(category: ServiceCategory) {
  return {
    id: category.id,
    name: category.name,
    description: category.description,
    status: category.status,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

function toPetTypeResponse(petType: PetType) {
  return {
    id: petType.id,
    name: petType.name,
    status: petType.status,
    createdAt: petType.createdAt,
    updatedAt: petType.updatedAt,
  };
}

type MasterDataKind<Row, Response> = {
  entity: EntityTarget<Row>;
  /** Query alias; the row id is bound as `<alias>Id`. */
  alias: string;
  /** Subject of the 404 / 409 messages. */
  label: string;
  targetType: AdminActivityTargetType;
  toResponse: (row: Row) => Response;
};

const SERVICE_CATEGORY = {
  entity: ServiceCategory,
  alias: 'category',
  label: 'Service category',
  targetType: 'SERVICE_CATEGORY',
  toResponse: toServiceCategoryResponse,
} satisfies MasterDataKind<ServiceCategory, unknown>;

const PET_TYPE = {
  entity: PetType,
  alias: 'petType',
  label: 'Pet type',
  targetType: 'PET_TYPE',
  toResponse: toPetTypeResponse,
} satisfies MasterDataKind<PetType, unknown>;

@Injectable()
export class AdminMasterDataService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly adminActivityLogService: AdminActivityLogService,
  ) {}

  async getServiceCategories(query: AdminMasterDataQueryDto) {
    const repository = this.dataSource.getRepository(ServiceCategory);
    const categories = await repository.find({
      where: query.status ? { status: query.status } : {},
      order: { name: 'ASC' },
    });

    return categories.map((category) => toServiceCategoryResponse(category));
  }

  async getServiceCategoryById(categoryId: string) {
    const category = await this.dataSource
      .getRepository(ServiceCategory)
      .findOne({
        where: { id: categoryId },
      });

    if (!category) {
      throw new NotFoundException('Service category not found');
    }

    return toServiceCategoryResponse(category);
  }

  async createServiceCategory(
    adminUserId: string,
    dto: CreateAdminServiceCategoryDto,
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(ServiceCategory);
        const category = repository.create({
          name: dto.name,
          description: dto.description ?? null,
          status: 'ACTIVE',
        });
        const savedCategory = await repository.save(category);

        await this.adminActivityLogService.record(manager, {
          adminUserId,
          action: 'SERVICE_CATEGORY_CREATED',
          targetType: 'SERVICE_CATEGORY',
          targetId: savedCategory.id,
          metadata: { initialStatus: 'ACTIVE' },
        });

        return toServiceCategoryResponse(savedCategory);
      });
    } catch (error) {
      throw toConflictIfUniqueViolation(
        error,
        'Service category name already exists',
      );
    }
  }

  async updateServiceCategory(
    adminUserId: string,
    categoryId: string,
    dto: UpdateAdminServiceCategoryDto,
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(ServiceCategory);
        const category = await findLockedById(
          manager,
          ServiceCategory,
          'category',
          categoryId,
          'Service category not found',
        );

        const changedFields: Array<'name' | 'description'> = [];

        if (dto.name !== undefined && dto.name !== category.name) {
          category.name = dto.name;
          changedFields.push('name');
        }

        if (
          dto.description !== undefined &&
          dto.description !== category.description
        ) {
          category.description = dto.description;
          changedFields.push('description');
        }

        const savedCategory = await repository.save(category);

        if (changedFields.length > 0) {
          await this.adminActivityLogService.record(manager, {
            adminUserId,
            action: 'SERVICE_CATEGORY_UPDATED',
            targetType: 'SERVICE_CATEGORY',
            targetId: savedCategory.id,
            metadata: { changedFields },
          });
        }

        return toServiceCategoryResponse(savedCategory);
      });
    } catch (error) {
      throw toConflictIfUniqueViolation(
        error,
        'Service category name already exists',
      );
    }
  }

  activateServiceCategory(adminUserId: string, categoryId: string) {
    return this.transitionMasterData(
      SERVICE_CATEGORY,
      adminUserId,
      categoryId,
      'INACTIVE',
      'ACTIVE',
      'SERVICE_CATEGORY_ACTIVATED',
    );
  }

  deactivateServiceCategory(adminUserId: string, categoryId: string) {
    return this.transitionMasterData(
      SERVICE_CATEGORY,
      adminUserId,
      categoryId,
      'ACTIVE',
      'INACTIVE',
      'SERVICE_CATEGORY_DEACTIVATED',
    );
  }

  async getPetTypes(query: AdminMasterDataQueryDto) {
    const repository = this.dataSource.getRepository(PetType);
    const petTypes = await repository.find({
      where: query.status ? { status: query.status } : {},
      order: { name: 'ASC' },
    });

    return petTypes.map((petType) => toPetTypeResponse(petType));
  }

  async getPetTypeById(petTypeId: string) {
    const petType = await this.dataSource.getRepository(PetType).findOne({
      where: { id: petTypeId },
    });

    if (!petType) {
      throw new NotFoundException('Pet type not found');
    }

    return toPetTypeResponse(petType);
  }

  async createPetType(adminUserId: string, dto: CreateAdminPetTypeDto) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(PetType);
        const petType = repository.create({
          name: dto.name,
          status: 'ACTIVE',
        });
        const savedPetType = await repository.save(petType);

        await this.adminActivityLogService.record(manager, {
          adminUserId,
          action: 'PET_TYPE_CREATED',
          targetType: 'PET_TYPE',
          targetId: savedPetType.id,
          metadata: { initialStatus: 'ACTIVE' },
        });

        return toPetTypeResponse(savedPetType);
      });
    } catch (error) {
      throw toConflictIfUniqueViolation(error, 'Pet type name already exists');
    }
  }

  async updatePetType(
    adminUserId: string,
    petTypeId: string,
    dto: UpdateAdminPetTypeDto,
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(PetType);
        const petType = await findLockedById(
          manager,
          PetType,
          'petType',
          petTypeId,
          'Pet type not found',
        );

        const changedFields: Array<'name'> = [];

        if (dto.name !== undefined && dto.name !== petType.name) {
          petType.name = dto.name;
          changedFields.push('name');
        }

        const savedPetType = await repository.save(petType);

        if (changedFields.length > 0) {
          await this.adminActivityLogService.record(manager, {
            adminUserId,
            action: 'PET_TYPE_UPDATED',
            targetType: 'PET_TYPE',
            targetId: savedPetType.id,
            metadata: { changedFields },
          });
        }

        return toPetTypeResponse(savedPetType);
      });
    } catch (error) {
      throw toConflictIfUniqueViolation(error, 'Pet type name already exists');
    }
  }

  activatePetType(adminUserId: string, petTypeId: string) {
    return this.transitionMasterData(
      PET_TYPE,
      adminUserId,
      petTypeId,
      'INACTIVE',
      'ACTIVE',
      'PET_TYPE_ACTIVATED',
    );
  }

  deactivatePetType(adminUserId: string, petTypeId: string) {
    return this.transitionMasterData(
      PET_TYPE,
      adminUserId,
      petTypeId,
      'ACTIVE',
      'INACTIVE',
      'PET_TYPE_DEACTIVATED',
    );
  }

  /**
   * ACTIVE <-> INACTIVE for a master-data row (service category or pet type):
   * lock, check the current status, save, then audit in the same transaction.
   */
  private transitionMasterData<Row extends ServiceCategory | PetType, Response>(
    kind: MasterDataKind<Row, Response>,
    adminUserId: string,
    id: string,
    expectedStatus: MasterDataStatus,
    nextStatus: MasterDataStatus,
    activityAction: AdminActivityAction,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const row = await findLockedById(
        manager,
        kind.entity,
        kind.alias,
        id,
        `${kind.label} not found`,
      );

      assertCurrentStatus(
        row.status,
        expectedStatus,
        `${kind.label} must be ${expectedStatus} for this action`,
      );

      const fromStatus = row.status;
      row.status = nextStatus;

      const savedRow = await manager.getRepository(kind.entity).save(row);
      await this.adminActivityLogService.record(manager, {
        adminUserId,
        action: activityAction,
        targetType: kind.targetType,
        targetId: savedRow.id,
        metadata: { fromStatus, toStatus: nextStatus },
      });

      return kind.toResponse(savedRow);
    });
  }
}
