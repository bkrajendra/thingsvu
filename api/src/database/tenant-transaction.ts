import type { Sequelize, Transaction } from 'sequelize';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The only way to touch tenant-owned tables (ADR-002). Opens a managed
 * transaction, sets app.current_tenant_id transaction-locally, then runs fn.
 * Every query inside fn must pass { transaction }; a query without it runs
 * with no tenant set and RLS returns nothing (fails closed).
 */
export async function withTenantTransaction<T>(
  sequelize: Sequelize,
  tenantId: string,
  fn: (transaction: Transaction) => Promise<T>,
): Promise<T> {
  if (!UUID_RE.test(tenantId)) {
    throw new Error('withTenantTransaction: tenantId must be a UUID');
  }
  return sequelize.transaction(async (transaction) => {
    await sequelize.query(
      "SELECT set_config('app.current_tenant_id', :tenantId, true)",
      { replacements: { tenantId }, transaction },
    );
    return fn(transaction);
  });
}
