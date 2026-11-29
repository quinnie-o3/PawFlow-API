import type { WhereExpressionBuilder } from 'typeorm';

import type { Provider } from '../../providers/entities/provider.entity';
import type { ServiceCategory } from '../../services/entities/service-category.entity';
import type { Service } from '../../services/entities/service.entity';

/**
 * The single public-catalogue visibility rule (provider discovery, service
 * discovery, slot discovery, public reviews):
 * - a provider is public only while APPROVED;
 * - a service is offered publicly only while ACTIVE, in an ACTIVE category,
 *   by a public provider.
 *
 * Every public query applies the rule through these helpers so it is
 * written, and changed, in one place.
 */
export const PUBLIC_PROVIDER_APPROVAL_STATUS: Provider['approvalStatus'] =
  'APPROVED';
export const PUBLIC_SERVICE_STATUS: Service['status'] = 'ACTIVE';
export const PUBLIC_CATEGORY_STATUS: ServiceCategory['status'] = 'ACTIVE';

// One parameter per rule. TypeORM reuses a parameter's placeholder for every
// occurrence of its name and pushes parameters set on a subquery up to the
// parent, so the helpers can be applied in the same query and its subqueries.
const PARAMS = {
  provider: 'publicProviderApprovalStatus',
  service: 'publicServiceStatus',
  category: 'publicCategoryStatus',
} as const;

/** `AND <provider>.approvalStatus = 'APPROVED'`. */
export function andWherePublicProvider<T extends WhereExpressionBuilder>(
  builder: T,
  providerAlias: string,
): T {
  builder.andWhere(`${providerAlias}.approvalStatus = :${PARAMS.provider}`, {
    [PARAMS.provider]: PUBLIC_PROVIDER_APPROVAL_STATUS,
  });

  return builder;
}

/** `AND <service>.status = 'ACTIVE' AND <category>.status = 'ACTIVE'`. */
export function andWherePublicOffer<T extends WhereExpressionBuilder>(
  builder: T,
  aliases: { service: string; category: string },
): T {
  builder
    .andWhere(`${aliases.service}.status = :${PARAMS.service}`, {
      [PARAMS.service]: PUBLIC_SERVICE_STATUS,
    })
    .andWhere(`${aliases.category}.status = :${PARAMS.category}`, {
      [PARAMS.category]: PUBLIC_CATEGORY_STATUS,
    });

  return builder;
}

/**
 * The full rule for a query joining service, provider and category:
 * service ACTIVE, provider APPROVED, category ACTIVE (in that order).
 */
export function andWherePublicCatalog<T extends WhereExpressionBuilder>(
  builder: T,
  aliases: { service: string; provider: string; category: string },
): T {
  builder.andWhere(`${aliases.service}.status = :${PARAMS.service}`, {
    [PARAMS.service]: PUBLIC_SERVICE_STATUS,
  });
  andWherePublicProvider(builder, aliases.provider);
  builder.andWhere(`${aliases.category}.status = :${PARAMS.category}`, {
    [PARAMS.category]: PUBLIC_CATEGORY_STATUS,
  });

  return builder;
}
