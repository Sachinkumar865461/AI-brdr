import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, type SqliteDb } from '../src/db/connection.js';
import { runMigrations } from '../src/db/migrations.js';

let db: SqliteDb | undefined;

afterEach(() => {
  db?.close();
  db = undefined;
});

function setup(): SqliteDb {
  db = createDatabase(':memory:');
  runMigrations(db);
  return db;
}

describe('initial SQLite schema', () => {
  it('stores conversations and messages with cascade delete', () => {
    const conn = setup();
    const now = new Date().toISOString();

    conn
      .prepare(
        'INSERT INTO conversations (id, title, source, metadata_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('c1', 'First chat', 'desktop', JSON.stringify({ language: 'en' }), now, now);

    conn
      .prepare(
        'INSERT INTO messages (id, conversation_id, role, content, modality, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('m1', 'c1', 'user', 'Hello', 'voice', now);

    const row = conn
      .prepare('SELECT c.title, m.content, m.modality FROM conversations c JOIN messages m ON m.conversation_id = c.id')
      .get() as { title: string; content: string; modality: string } | undefined;
    expect(row).toEqual({ title: 'First chat', content: 'Hello', modality: 'voice' });

    conn.prepare('DELETE FROM conversations WHERE id = ?').run('c1');
    const remaining = conn.prepare('SELECT COUNT(*) AS count FROM messages').get() as { count: number };
    expect(remaining.count).toBe(0);
  });

  it('upserts non-secret app settings and records activity logs', () => {
    const conn = setup();
    const now = new Date().toISOString();

    conn
      .prepare('INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)')
      .run('assistant.language', JSON.stringify('en'), now);
    conn
      .prepare('UPDATE app_settings SET value_json = ?, updated_at = ? WHERE key = ?')
      .run(JSON.stringify('hi'), now, 'assistant.language');

    const setting = conn.prepare('SELECT value_json FROM app_settings WHERE key = ?').get('assistant.language') as
      | { value_json: string }
      | undefined;
    expect(setting?.value_json).toBe('"hi"');

    conn
      .prepare(
        'INSERT INTO activity_logs (id, event_type, status, actor, target, details_json, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run('a1', 'tool.requested', 'denied', 'desktop', 'email.send', JSON.stringify({ reason: 'user declined' }), 12, now);

    const log = conn.prepare('SELECT status, actor FROM activity_logs WHERE id = ?').get('a1') as
      | { status: string; actor: string }
      | undefined;
    expect(log).toEqual({ status: 'denied', actor: 'desktop' });
  });
});
