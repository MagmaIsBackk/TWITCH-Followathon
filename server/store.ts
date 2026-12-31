import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import session from 'express-session';
import type { HistoryEvent } from '../shared/model.js';

/** All database-specific operations live here; services only use this repository. */
export class Store {
  db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, eventId TEXT UNIQUE,
        at INTEGER NOT NULL, user TEXT NOT NULL, kind TEXT NOT NULL, quantity INTEGER NOT NULL,
        addedMs REAL NOT NULL, requestedMs REAL NOT NULL, test INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER NOT NULL);`);
    const columns = this.db.prepare('PRAGMA table_info(events)').all() as { name: string }[];
    if (!columns.some(c => c.name === 'channel')) this.db.exec('ALTER TABLE events ADD COLUMN channel TEXT');
  }
  get<T>(key: string): T | undefined {
    const row = this.db.prepare('SELECT value FROM kv WHERE key=?').get(key) as { value: string } | undefined;
    return row ? JSON.parse(row.value) as T : undefined;
  }
  set(key: string, value: unknown) { this.db.prepare('INSERT INTO kv VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value)); }
  delete(key: string) { this.db.prepare('DELETE FROM kv WHERE key=?').run(key); }
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  hasEvent(id: string) { return !!this.db.prepare('SELECT 1 FROM events WHERE eventId=?').get(id); }
  addEvent(event: Omit<HistoryEvent, 'id'>): HistoryEvent {
    const result = this.db.prepare('INSERT INTO events(eventId,at,user,kind,quantity,addedMs,requestedMs,test,channel) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(event.eventId, event.at, event.user, event.kind, event.quantity, event.addedMs, event.requestedMs, Number(event.test), event.channel);
    return { ...event, id: Number(result.lastInsertRowid) };
  }
  history(before = Number.MAX_SAFE_INTEGER, limit = 50): HistoryEvent[] {
    return (this.db.prepare('SELECT * FROM events WHERE id<? ORDER BY id DESC LIMIT ?').all(before, limit) as unknown as HistoryEvent[])
      .map(row => ({ ...row, test: !!row.test }));
  }
  /** Signs out one member everywhere. */
  clearSessions(user: string) { this.db.prepare("DELETE FROM sessions WHERE json_extract(value,'$.user')=?").run(user); }
  close() { this.db.close(); }
}
export class SessionStore extends session.Store {
  constructor(private store: Store) { super(); }
  get(sid: string, cb: (err?: unknown, session?: session.SessionData | null) => void) {
    try {
      const row = this.store.db.prepare('SELECT value FROM sessions WHERE sid=? AND expires>?').get(sid, Date.now()) as { value: string } | undefined;
      cb(null, row ? JSON.parse(row.value) : null);
    } catch (e) { cb(e); }
  }
  set(sid: string, data: session.SessionData, cb?: (err?: unknown) => void) {
    try {
      this.store.db.prepare('INSERT INTO sessions VALUES (?,?,?) ON CONFLICT(sid) DO UPDATE SET value=excluded.value,expires=excluded.expires')
        .run(sid, JSON.stringify(data), data.cookie.expires ? new Date(data.cookie.expires).getTime() : Date.now() + 86400000);
      this.store.db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now()); cb?.();
    } catch (e) { cb?.(e); }
  }
  destroy(sid: string, cb?: (err?: unknown) => void) {
    try { this.store.db.prepare('DELETE FROM sessions WHERE sid=?').run(sid); cb?.(); } catch (e) { cb?.(e); }
  }
}
