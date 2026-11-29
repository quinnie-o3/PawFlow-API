import type { DataSource } from 'typeorm';

import { createOfflineDataSource } from '../../../test/helpers/offline-query-capture';
import { Provider } from '../../providers/entities/provider.entity';
import { Service } from '../../services/entities/service.entity';
import {
  andWherePublicCatalog,
  andWherePublicOffer,
  andWherePublicProvider,
} from './public-visibility.util';

describe('public-visibility.util', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createOfflineDataSource();
  });

  const serviceQuery = () =>
    dataSource
      .getRepository(Service)
      .createQueryBuilder('service')
      .innerJoin('service.provider', 'provider')
      .innerJoin('service.category', 'category');

  const whereOf = (sql: string) => sql.split(' WHERE ')[1];

  it('andWherePublicCatalog: service ACTIVE, provider APPROVED, category ACTIVE, in that order', () => {
    const [sql, params] = andWherePublicCatalog(serviceQuery(), {
      service: 'service',
      provider: 'provider',
      category: 'category',
    }).getQueryAndParameters();

    expect(whereOf(sql)).toBe(
      '"service"."status" = $1 AND "provider"."approval_status" = $2 AND "category"."status" = $3',
    );
    expect(params).toEqual(['ACTIVE', 'APPROVED', 'ACTIVE']);
  });

  it('is safe as the first condition and keeps earlier conditions', () => {
    const [sql, params] = andWherePublicProvider(
      serviceQuery().where('service.id = :id', { id: '7' }),
      'provider',
    ).getQueryAndParameters();

    expect(whereOf(sql)).toBe(
      '"service"."id" = $1 AND "provider"."approval_status" = $2',
    );
    expect(params).toEqual(['7', 'APPROVED']);
  });

  it('andWherePublicOffer applies to any service/category aliases', () => {
    const [sql] = andWherePublicOffer(serviceQuery(), {
      service: 'service',
      category: 'category',
    }).getQueryAndParameters();

    expect(whereOf(sql)).toBe(
      '"service"."status" = $1 AND "category"."status" = $2',
    );
  });

  it('works inside subqueries: parameters reach the parent and placeholders are shared', () => {
    const builder = dataSource
      .getRepository(Provider)
      .createQueryBuilder('provider');
    // One EXISTS subquery per keyword term, as provider search builds them.
    const offerExists = (offer: string, category: string) => {
      const subQuery = builder
        .subQuery()
        .select('1')
        .from(Service, offer)
        .innerJoin(`${offer}.category`, category)
        .where(`${offer}.providerId = provider.id`);

      return andWherePublicOffer(subQuery, { service: offer, category }).getQuery();
    };

    andWherePublicProvider(builder, 'provider')
      .andWhere(`EXISTS ${offerExists('offer0', 'category0')}`)
      .andWhere(`EXISTS ${offerExists('offer1', 'category1')}`);

    const [sql, params] = builder.getQueryAndParameters();

    expect(params).toEqual(['APPROVED', 'ACTIVE', 'ACTIVE']);
    expect(sql).toContain('"offer0"."status" = $2 AND "category0"."status" = $3');
    expect(sql).toContain('"offer1"."status" = $2 AND "category1"."status" = $3');
  });
});
