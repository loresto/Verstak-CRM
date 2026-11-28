import { sqlite } from "@/lib/db";

/**
 * Новый клиент подтвердил номер — карточка создана автоматически,
 * но имя в ней служебное. Спрашиваем имя один раз и запоминаем запрос в bot_state.
 */
export function askClientName(maxUserId: string) {
  sqlite
    .prepare(
      `INSERT INTO bot_state (max_user_id, action, booking_id, payload, created_at)
       VALUES (?, 'reg_name', 0, '', datetime('now','localtime'))
       ON CONFLICT(max_user_id) DO UPDATE SET action = 'reg_name', booking_id = 0,
         payload = '', created_at = datetime('now','localtime')`
    )
    .run(maxUserId);
}

export function awaitingClientName(maxUserId: string): boolean {
  const row = sqlite
    .prepare(
      `SELECT 1 FROM bot_state WHERE max_user_id = ? AND action = 'reg_name'
         AND datetime(created_at) >= datetime('now','localtime','-30 minutes')`
    )
    .get(maxUserId);
  return Boolean(row);
}

export function cancelClientName(maxUserId: string) {
  sqlite.prepare("DELETE FROM bot_state WHERE max_user_id = ? AND action = 'reg_name'").run(maxUserId);
}

/** Имя человека: буквы, пробел, дефис; без цифр и команд. */
export function looksLikeName(text: string): boolean {
  const t = text.trim();
  return t.length >= 2 && t.length <= 60 && /^[А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z\s-]*$/.test(t);
}

/** Записать имя в карточку, привязанную к этому MAX. */
export function saveClientName(maxUserId: string, name: string): { ok: boolean; name?: string } {
  const row = sqlite
    .prepare(
      `SELECT c.id, c.name FROM bot_links l JOIN clients c ON c.phone = l.phone WHERE l.max_user_id = ?`
    )
    .get(maxUserId) as { id: number; name: string } | undefined;
  if (!row) return { ok: false };
  const clean = name.trim().replace(/\s+/g, " ");
  sqlite.prepare("UPDATE clients SET name = ? WHERE id = ?").run(clean, row.id);
  cancelClientName(maxUserId);
  return { ok: true, name: clean };
}
