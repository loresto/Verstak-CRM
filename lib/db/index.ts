import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

const file =
  process.env.CRM_DB || path.join(process.cwd(), "data", "crm3.db");

function ensureDir() {
  fs.mkdirSync(path.dirname(file), { recursive: true });
}

// В dev Next перезагружает модули — соединение переиспользуем, иначе файл БД
// остаётся заблокированным старыми экземплярами.
const globalForDb = globalThis as unknown as {
  __crm3?: { db: BetterSQLite3Database<typeof schema>; sqlite: Database.Database };
};

function init() {
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  return { db: drizzle(sqlite, { schema }), sqlite };
}

const conn = globalForDb.__crm3 ?? init();
export const db: BetterSQLite3Database<typeof schema> = conn.db;
export const sqlite = conn.sqlite;
if (process.env.NODE_ENV !== "production") globalForDb.__crm3 = conn;

export { schema };
export * from "./schema";
