import { sqlite } from "@/lib/db";

export type ClientLinkResult =
  | { ok: true; name: string; phone: string }
  | { ok: false; error: "token" | "phone" };

/**
 * Привязка клиента по токену кабинета из QR: телефон вводить не нужно.
 * Чужой профиль с тем же телефоном не перетираем молча — возвращаем ошибку.
 */
export function linkClientByToken(token: string, maxUserId: string): ClientLinkResult {
  const row = sqlite
    .prepare(
      `SELECT c.name, c.phone FROM client_tokens t JOIN clients c ON c.id = t.client_id
       WHERE t.token = ?`
    )
    .get(token) as { name: string; phone: string } | undefined;
  if (!row) return { ok: false, error: "token" };

  const byPhone = sqlite.prepare("SELECT max_user_id FROM bot_links WHERE phone = ?").get(row.phone) as
    | { max_user_id: string }
    | undefined;
  if (byPhone && byPhone.max_user_id !== maxUserId) return { ok: false, error: "phone" };

  // Один MAX — одна карточка клиента: старую привязку этого профиля заменяем.
  sqlite.prepare("DELETE FROM bot_links WHERE max_user_id = ?").run(maxUserId);
  sqlite
    .prepare(
      `INSERT INTO bot_links (phone, max_user_id, name) VALUES (?,?,?)
       ON CONFLICT(phone) DO UPDATE SET max_user_id = excluded.max_user_id, name = excluded.name`
    )
    .run(row.phone, maxUserId, row.name);

  return { ok: true, name: row.name, phone: row.phone };
}
