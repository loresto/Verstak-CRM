/**
 * Резервные копии SQLite: вся CRM — один файл, поэтому копия делается
 * штатным backup API (учитывает WAL), а не копированием файла.
 */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { sqlite } from "@/lib/db";
import { todayISO } from "@/lib/date";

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
  const today = todayISO();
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

export type RestoreResult = { ok: true; safety: string } | { ok: false; error: string };

/**
 * Восстановление базы из копии.
 *
 * 1. Проверяем, что файл открывается и в нём есть таблица нарядов.
 * 2. Снимаем копию текущей базы — восстановление можно отменить.
 * 3. Подменяем содержимое живого соединения (deserialize), не останавливая сервер.
 */
export async function restoreBackup(name: string): Promise<RestoreResult> {
  const full = backupPath(name);
  if (!full) return { ok: false, error: "Копия не найдена" };

  try {
    const check = new Database(full, { readonly: true, fileMustExist: true });
    try {
      const orders = check.prepare("SELECT COUNT(*) c FROM orders").get() as { c: number };
      const users = check.prepare("SELECT COUNT(*) c FROM users").get() as { c: number };
      if (!orders || !users) return { ok: false, error: "В файле нет таблиц CRM" };
    } finally {
      check.close();
    }

    const safety = await createBackup("before-restore");
    if (!safety.ok || !safety.name) {
      return { ok: false, error: `Не удалось сохранить текущую базу: ${safety.error || "неизвестно"}` };
    }

    // Сервер не останавливаем: подключаем копию вторым файлом и переносим таблицы.
    // Так же поступает SQLite .restore — без подмены файла под работающим процессом.
    sqlite.pragma("foreign_keys = OFF");
    try {
      sqlite.prepare("ATTACH DATABASE ? AS bak").run(full);
      const tables = sqlite
        .prepare(
          `SELECT name FROM bak.sqlite_master
           WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '_migrations'`
        )
        .all() as { name: string }[];

      const restore = sqlite.transaction(() => {
        const copied = new Set(tables.map((t) => t.name));
        // Таблицы, которых в копии ещё не было (новые миграции), очищаем:
        // иначе в них останутся данные «из будущего» относительно копии.
        const current = sqlite
          .prepare(
            `SELECT name FROM main.sqlite_master
             WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '_migrations'`
          )
          .all() as { name: string }[];
        for (const { name } of current) {
          if (copied.has(name)) continue;
          sqlite.prepare(`DELETE FROM main."${name.replace(/"/g, '""')}"`).run();
        }

        for (const { name } of tables) {
          const quote = `"${name.replace(/"/g, '""')}"`;
          const mainCols = (sqlite.prepare(`PRAGMA main.table_info(${quote})`).all() as { name: string }[]).map(
            (c) => c.name
          );
          const bakCols = new Set(
            (sqlite.prepare(`PRAGMA bak.table_info(${quote})`).all() as { name: string }[]).map((c) => c.name)
          );
          const cols = mainCols.filter((c) => bakCols.has(c));
          if (!cols.length) continue;
          const list = cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(", ");
          sqlite.prepare(`DELETE FROM main.${quote}`).run();
          sqlite.prepare(`INSERT INTO main.${quote} (${list}) SELECT ${list} FROM bak.${quote}`).run();
        }
      });
      restore();
    } finally {
      try {
        sqlite.prepare("DETACH DATABASE bak").run();
      } catch {
        /* уже отключена */
      }
      sqlite.pragma("foreign_keys = ON");
    }
    sqlite.pragma("wal_checkpoint(TRUNCATE)");

    // Отметка в уже восстановленной базе: видно, что и когда подменили.
    sqlite
      .prepare(
        "INSERT INTO settings (key, value) VALUES ('backup_restored_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      )
      .run(new Date().toISOString().slice(0, 19).replace("T", " "));
    // Сессии из копии могут быть чужими — требуем войти заново.
    sqlite.prepare("DELETE FROM sessions").run();
    return { ok: true, safety: safety.name };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Не получилось восстановить" };
  }
}
