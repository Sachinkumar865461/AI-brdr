import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, type SqliteDb } from '../src/db/connection.js';
import { runMigrations } from '../src/db/migrations.js';

let db: SqliteDb | undefined;

afterEach(() => {
  db?.close();
  db = undefined;
});

describe('runMigrations', () => {
  it('creates all initial tables and is idempotent', () => {
    db = createDatabase(':memory:');

    expect(runMigrations(db)).toEqual(['001_initial']);
    expect(runMigrations(db)).toEqual([]);

    const tables = (db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as { name: string }[]).map((row) => row.name);

    expect(tables).toEqual([
      'activity_logs',
      'app_settings',
      'conversations',
      'messages',
      'schema_migrations',
    ]);
  });

  it('enforces foreign keys', () => {
    db = createDatabase(':memory:');
    runMigrations(db);

    expect(() =>
      db!
        .prepare(
          'INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run('m1', 'missing-conversation', 'user', 'hello', new Date().toISOString()),
    ).toThrow(/FOREIGN KEY/);
  });

  it('detects edited migrations via checksum mismatch', () => {
    db = createDatabase(':memory:');
    runMigrations(db);

    expect(() =>
      runMigrations(db!, [
        { version: 1, name: '001_initial', sql: 'SELECT 1;' },
      ]),
    ).toThrow(/checksum mismatch/);
  });
});
