import { Inject, Injectable } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/sequelize';
import { QueryTypes, type Sequelize, type Transaction } from 'sequelize';
import { TenantContext } from '../tenancy/tenant-context';
import { withTenantTransaction } from './tenant-transaction';

/**
 * Nest-facing wrapper around withTenantTransaction. `run` takes the tenant
 * from the request's TenantContext; `runAs` is for trusted callers that
 * resolved the tenant themselves (device auth, workers, seed scripts).
 * Do all reads and writes of a unit of work inside one callback: a model
 * saved outside the transaction has no tenant set and RLS drops the write.
 */
@Injectable()
export class TenantDb {
  constructor(
    @Inject(getConnectionToken()) private readonly sequelize: Sequelize,
  ) {}

  run<T>(
    fn: (transaction: Transaction, tenantId: string) => Promise<T>,
  ): Promise<T> {
    const { tenantId } = TenantContext.getOrThrow();
    return this.runAs(tenantId, fn);
  }

  runAs<T>(
    tenantId: string,
    fn: (transaction: Transaction, tenantId: string) => Promise<T>,
  ): Promise<T> {
    return withTenantTransaction(this.sequelize, tenantId, (t) =>
      fn(t, tenantId),
    );
  }

  query(sql: string, options: Parameters<Sequelize['query']>[1]) {
    return this.sequelize.query(sql, options);
  }

  /** SELECT (or ... RETURNING) inside a tenant transaction, typed rows. */
  select<T extends object>(
    sql: string,
    options: {
      replacements?: Record<string, unknown>;
      transaction: Transaction;
    },
  ): Promise<T[]> {
    return this.sequelize.query<T>(sql, {
      ...options,
      type: QueryTypes.SELECT,
    });
  }
}
