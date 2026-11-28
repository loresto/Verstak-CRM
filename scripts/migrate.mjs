import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const root = process.cwd();
const dir = path.join(root, "data");
fs.mkdirSync(dir, { recursive: true });

const db = new Database(path.join(dir, "crm3.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
const files = fs
  .readdirSync(path.join(root, "db", "migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort();

db.exec(
  `CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now','localtime')))`
);
const applied = new Set(db.prepare("SELECT name FROM _migrations").all().map((r) => r.name));
const pending = files.filter((f) => !applied.has(f));

// Перед миграциями — копия базы: откатиться можно файлом, даже если SQL сработал не так.
if (pending.length) {
  const backups = path.join(dir, "backups");
  fs.mkdirSync(backups, { recursive: true });
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace("T", "-")
    .slice(0, 15);
  const copy = path.join(backups, `crm3-${stamp}-pre-migrate.db`);
  db.pragma("wal_checkpoint(TRUNCATE)");
  fs.copyFileSync(path.join(dir, "crm3.db"), copy);
  console.log("копия перед миграцией:", path.basename(copy));
}

for (const f of pending) {
  const sql = fs.readFileSync(path.join(root, "db", "migrations", f), "utf8");
  db.transaction(() => {
    db.exec(sql);
    db.prepare("INSERT INTO _migrations (name) VALUES (?)").run(f);
  })();
  console.log("applied", f);
}
db.close();
console.log("БД готова: data/crm3.db");
