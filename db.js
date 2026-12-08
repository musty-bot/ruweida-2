import { DatabaseSync } from 'node:sqlite';

// FEED DB
export const feedDb = new DatabaseSync('ruweida.db');
feedDb.exec('PRAGMA journal_mode = WAL;');
feedDb.exec('PRAGMA busy_timeout = 5000;');

feedDb.exec(`
  CREATE TABLE IF NOT EXISTS statuses (
    id TEXT NOT NULL,
    source TEXT NOT NULL,
    participant TEXT NOT NULL,
    kind TEXT NOT NULL,
    text TEXT,
    posted_at INTEGER,
    viewed_at INTEGER,
    reaction TEXT,
    key_json TEXT,
    PRIMARY KEY (id, source)
  );
  CREATE TABLE IF NOT EXISTS burners (
    source TEXT PRIMARY KEY,
    display_name TEXT,
    joined_at INTEGER,
    last_seen INTEGER,
    paired_at INTEGER,
    pairing_method TEXT,
    needs_repair INTEGER DEFAULT 0
  );
`);

export function registerBurner(source) {
  feedDb.prepare(`
    INSERT INTO burners (source, display_name, joined_at, last_seen)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(source) DO UPDATE SET last_seen = excluded.last_seen
  `).run(source, source, Date.now(), Date.now());
}

// SESSION DB
export const sessionDb = new DatabaseSync('sessions.db');
sessionDb.exec('PRAGMA journal_mode = WAL;');
sessionDb.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    sess TEXT,
    expire INTEGER
  );
`);