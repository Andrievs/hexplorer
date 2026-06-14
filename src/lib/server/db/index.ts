import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import fs from 'node:fs';
import path from 'node:path';
import * as schema from './schema';

const dbPath = process.env.DATABASE_PATH ?? 'data/hexmap.db';
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const sqlite = new Database(dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');
// with WAL, NORMAL is the recommended sync level: still crash-safe, and it
// skips an fsync on every commit (only risks durability on OS/power loss)
sqlite.pragma('synchronous = NORMAL');
// wait briefly instead of erroring if another writer holds the lock
sqlite.pragma('busy_timeout = 5000');

export const db = drizzle(sqlite, { schema });

migrate(db, { migrationsFolder: 'drizzle' });
