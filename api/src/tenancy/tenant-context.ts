import { AsyncLocalStorage } from 'node:async_hooks';
import type { TenantRole } from '../common/roles';

/**
 * Server-derived only. Built by TenantContextMiddleware from the tenant
 * registry, the session's internal user id and the membership tables;
 * never from request bodies, query strings or token claims.
 */
export interface TenantContextValue {
  tenantId: string;
  slug: string;
  name: string;
  /** Present when the caller is logged in and has an active membership. */
  userId?: string;
  membershipId?: string;
  roles?: readonly TenantRole[];
  membershipVersion?: number;
}

const storage = new AsyncLocalStorage<Readonly<TenantContextValue>>();

export const TenantContext = {
  run<T>(value: TenantContextValue, fn: () => T): T {
    return storage.run(
      Object.freeze({
        ...value,
        roles: value.roles && Object.freeze([...value.roles]),
      }),
      fn,
    );
  },
  get(): Readonly<TenantContextValue> | undefined {
    return storage.getStore();
  },
  getOrThrow(): Readonly<TenantContextValue> {
    const value = storage.getStore();
    if (!value) throw new Error('No tenant context set for this request');
    return value;
  },
};
