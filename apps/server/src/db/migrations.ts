import { createHash } from 'node:crypto';
import type { SqliteDb } from './connection.js';
import { MIGRATIONS, type Migration } from './migrations/index.js';

export interface MigrationRecord {
  version: number;
  name: string;
  checksum: string;
  applied_at: string;
}

function checksumOf(sql: string): string {
  return createHash('sha256').update(sql).digest('hex');
}

/** Idempotent, transaction-wrapped migration runner. Returns newly applied names. */
export function runMigrations(db: SqliteDb, migrations: readonly Migration[] = MIGRATIONS): string[] {
  db.exec(`
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL
);
`);

  const rows = db
    .prepare('SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version')
    .all() as MigrationRecord[];
  const applied = new Map(rows.map((row) => [row.version, row]));

  const newlyApplied: string[] = [];
  for (const migration of [...migrations].sort((a, b) => a.version - b.version)) {
    const checksum = checksumOf(migration.sql);
    const existing = applied.get(migration.version);
    if (existing) {
      if (existing.checksum !== checksum || existing.name !== migration.name) {
        throw new Error(`Migration checksum mismatch for version ${migration.version} (${migration.name})`);
      }
      continue;
    }

    const apply = db.transaction(() => {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)').run(
        migration.version,
        migration.name,
        checksum,
        new Date().toISOString(),
      );
    });
    apply();
    newlyApplied.push(migration.name);
  }

  return newlyApplied;
}
