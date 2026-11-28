/**
 * Резервные копии SQLite: вся CRM — один файл, поэтому копия делается
 * штатным backup API (учитывает WAL), а не копированием файла.
 */
import fs from "node:fs";
import path from "node:path";
import { sqlite } from "@/lib/db";

const DIR = path.join(process.cwd(), "data", "backups");

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export type BackupInfo = { name: string; size: number; createdAt: string };

export function listBackups(): BackupInfo[] {
  try {
    return fs
      .readdirSync(DIR)
      .filter((f) => f.endsWith(".db"))
      .map((name) => {
        const st = fs.statSync(path.join(DIR, name));
        return { name, size: st.size, createdAt: st.mtime.toISOString() };
      })
      .sort((a, b) => b.name.localeCompare(a.name));
  } catch {
    return [];
  }
}

/** Создаёт копию базы. reason попадает в имя файла — видно, что это было. */
export async function createBackup(reason = "manual"): Promise<{ ok: boolean; name?: string; error?: string }> {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const safe = reason.replace(/[^a-z0-9_-]+/gi, "-").slice(0, 24) || "manual";
    const name = `crm3-${stamp()}-${safe}.db`;
    await sqlite.backup(path.join(DIR, name));
    const keepDays = Math.max(1, Number(readKeepDays()) || 30);
    prune(keepDays);
    return { ok: true, name };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Не получилось" };
  }
}

function readKeepDays(): number {
  try {
    const row = sqlite.prepare("SELECT value FROM settings WHERE key = 'backup_keep_days'").get() as { value: string } | undefined;
    return Number(row?.value) || 30;
  } catch {
    return 30;
  }
}

export function prune(keepDays: number) {
  const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  for (const b of listBackups()) {
    if (new Date(b.createdAt).getTime() < cutoff) {
      try {
        fs.unlinkSync(path.join(DIR, b.name));
      } catch {
        /* копия занята — пропускаем */
      }
    }
  }
}

/** Одна копия в сутки: вызывается из цикла бота и со страницы «Службы». */
export async function maybeDailyBackup(): Promise<string | null> {
  const today = new Date().toISOString().slice(0, 10);
  const row = sqlite.prepare("SELECT value FROM settings WHERE key = 'backup_last'").get() as { value: string } | undefined;
  if (row?.value === today) return null;
  const res = await createBackup("daily");
  if (res.ok) {
    sqlite
      .prepare(
        "INSERT INTO settings (key, value) VALUES ('backup_last', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      )
      .run(today);
    return res.name || null;
  }
  return null;
}

export function backupPath(name: string): string | null {
  // Только имя файла из нашей папки — без путей из запроса.
  if (!/^[a-z0-9._-]+\.db$/i.test(name)) return null;
  const full = path.join(DIR, name);
  return fs.existsSync(full) ? full : null;
}
