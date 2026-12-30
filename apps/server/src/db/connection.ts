import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export type SqliteDb = Database.Database;

/** Creates a configured SQLite connection. Use ':memory:' in tests. */
export function createDatabase(filePath: string): SqliteDb {
  if (filePath !== ':memory:') {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const db = new Database(filePath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  return db;
}

let activeDb: SqliteDb | undefined;

export function initializeDatabase(filePath: string): SqliteDb {
  if (activeDb) {
    throw new Error('Database is already initialized');
  }
  activeDb = createDatabase(filePath);
  return activeDb;
}

export function getDb(): SqliteDb {
  if (!activeDb) {
    throw new Error('Database has not been initialized');
  }
  return activeDb;
}

export function closeDatabase(): void {
  if (activeDb) {
    activeDb.close();
    activeDb = undefined;
  }
}
