import { migration0001 } from './0001-platform';
import { migration0002 } from './0002-tenant-tables';
import { migration0003 } from './0003-telemetry';
import { migration0004 } from './0004-identity';
import type { SqlMigration } from './types';

// Append only. Never edit a migration that has been applied anywhere.
export const migrations: SqlMigration[] = [
  migration0001,
  migration0002,
  migration0003,
  migration0004,
];
