import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { maxSend, maxSendButtons, type MaxButton } from "@/lib/max";

/**
 * Единая точка отправки уведомлений в MAX.
 *
 * Каждое сообщение сначала попадает в `notify_outbox`, затем отправляется.
 * Если сеть или MAX ответили ошибкой, сообщение остаётся в очереди и уходит
 * повторно с паузой (30 с → 2 мин → 10 мин → 30 мин). Дедупликация по
 * `dedupe_key` не даёт отправить одно и то же событие дважды.
 */

export type NotifyTarget = {
  userId?: string | number | null;
  chatId?: string | number | null;
};

export type NotifyInput = {
  kind: string;
  target: NotifyTarget;
  text: string;
  buttons?: MaxButton[][];
  /** Ключ дедупликации: повторная постановка с тем же ключом игнорируется. */
  dedupeKey?: string;
};

export type FlushResult = { sent: number; failed: number; left: number };

export const NOTIFY_MAX_ATTEMPTS = 5;
const RETRY_DELAYS = ["30 seconds", "2 minutes", "10 minutes", "30 minutes"];

type OutboxRow = {
  id: number;
  kind: string;
  user_id: string | null;
  chat_id: string | null;
  text: string;
  buttons: string | null;
  attempts: number;
};

function autoKey(kind: string) {
  return `${kind}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
}

/** Поставить сообщение в очередь. null — дубликат или нечего отправлять. */
export function queueNotification(input: NotifyInput): number | null {
  const userId = input.target.userId == null ? "" : String(input.target.userId).trim();
  const chatId = input.target.chatId == null ? "" : String(input.target.chatId).trim();
  if (!userId && !chatId) return null;

  const text = String(input.text || "").trim().slice(0, 3900);
  if (!text) return null;

  const key = (input.dedupeKey || autoKey(input.kind)).slice(0, 200);
  const buttons = input.buttons?.length ? JSON.stringify(input.buttons) : null;

  const r = sqlite
    .prepare(
      `INSERT OR IGNORE INTO notify_outbox (kind, dedupe_key, user_id, chat_id, text, buttons)
       VALUES (?,?,?,?,?,?)`
    )
    .run(input.kind.slice(0, 40), key, userId || null, chatId || null, text, buttons);

  return r.changes ? Number(r.lastInsertRowid) : null;
}

/**
 * Забрать сообщение в работу. Атомарный переход pending → sending не даёт
 * веб-процессу и воркеру бота отправить одно и то же дважды.
 */
function claimNotification(id: number): boolean {
  const r = sqlite
    .prepare(
      `UPDATE notify_outbox
       SET status = 'sending', claimed_at = datetime('now','localtime')
       WHERE id = ? AND status IN ('pending','error')`
    )
    .run(id);
  return r.changes > 0;
}

/** Отправить одно сообщение из очереди и обновить его состояние. */
export async function deliverNotification(id: number): Promise<boolean> {
  if (!claimNotification(id)) return false;

  const row = sqlite
    .prepare(
      `SELECT id, kind, user_id, chat_id, text, buttons, attempts
       FROM notify_outbox WHERE id = ?`
    )
    .get(id) as OutboxRow | undefined;
  if (!row) return false;

  let buttons: MaxButton[][] = [];
  try {
    const parsed = row.buttons ? JSON.parse(row.buttons) : [];
    if (Array.isArray(parsed)) buttons = parsed as MaxButton[][];
  } catch {
    /* повреждённые кнопки не должны блокировать текст */
  }

  const res = buttons.length
    ? await maxSendButtons(row.user_id ?? null, row.chat_id ?? null, row.text, buttons)
    : await maxSend(row.user_id ?? null, row.chat_id ?? null, row.text);

  const attempts = row.attempts + 1;

  if (res.ok) {
    sqlite
      .prepare(
        `UPDATE notify_outbox
         SET status = 'sent', attempts = ?, error = NULL, claimed_at = NULL,
             sent_at = datetime('now','localtime')
         WHERE id = ?`
      )
      .run(attempts, id);
    try {
      sqlite
        .prepare("INSERT INTO bot_messages (chat_id, direction, text) VALUES (?,?,?)")
        .run(row.user_id || row.chat_id || "", "out", row.text.slice(0, 2000));
    } catch {
      /* журнал переписки не критичен */
    }
    return true;
  }

  const error = (res.error || `HTTP ${res.status || "?"}`).slice(0, 300);
  if (attempts >= NOTIFY_MAX_ATTEMPTS) {
    sqlite
      .prepare(
        "UPDATE notify_outbox SET status = 'error', attempts = ?, error = ?, claimed_at = NULL WHERE id = ?"
      )
      .run(attempts, error, id);
    // Видно в «Журнале»: сообщение клиенту не дошло, хотя действие выполнено.
    try {
      sqlite
        .prepare(
          "INSERT INTO audit_log (user_id, action, entity, entity_id, meta) VALUES (NULL, 'notify.error', 'notify', ?, ?)"
        )
        .run(id, JSON.stringify({ kind: row.kind, error }).slice(0, 2000));
    } catch {
      /* журнал не должен мешать очереди */
    }
  } else {
    const delay = RETRY_DELAYS[Math.min(attempts - 1, RETRY_DELAYS.length - 1)];
    sqlite
      .prepare(
        `UPDATE notify_outbox
         SET status = 'pending', attempts = ?, error = ?, claimed_at = NULL,
             next_at = datetime('now','localtime', ?)
         WHERE id = ?`
      )
      .run(attempts, error, `+${delay}`, id);
  }
  return false;
}

/**
 * Отправить всё, что созрело по времени. Вызывается воркером бота раз в 10 секунд
 * и вручную со страницы MAX-бота. includeErrors — повторно попробовать те
 * сообщения, которые уже исчерпали попытки.
 */
export async function flushNotifications(limit = 20, includeErrors = false): Promise<FlushResult> {
  // Процесс мог упасть между захватом и отправкой — возвращаем такие сообщения.
  sqlite
    .prepare(
      `UPDATE notify_outbox
       SET status = 'pending', claimed_at = NULL
       WHERE status = 'sending' AND claimed_at < datetime('now','localtime','-5 minutes')`
    )
    .run();

  if (includeErrors) {
    sqlite
      .prepare(
        `UPDATE notify_outbox
         SET status = 'pending', attempts = 0, claimed_at = NULL,
             next_at = datetime('now','localtime')
         WHERE status = 'error'`
      )
      .run();
  }

  const rows = sqlite
    .prepare(
      `SELECT id FROM notify_outbox
       WHERE status = 'pending' AND next_at <= datetime('now','localtime')
       ORDER BY id LIMIT ?`
    )
    .all(Math.min(200, Math.max(1, limit))) as { id: number }[];

  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    const ok = await deliverNotification(row.id);
    if (ok) sent++;
    else failed++;
  }

  const left = (
    sqlite.prepare("SELECT COUNT(*) AS n FROM notify_outbox WHERE status = 'pending'").get() as {
      n: number;
    }
  ).n;

  return { sent, failed, left };
}

/** Сообщение клиенту: в очередь и сразу попытка отправки. */
export async function sendClientMax(
  target: NotifyTarget,
  text: string,
  opts: { kind?: string; dedupeKey?: string; buttons?: MaxButton[][] } = {}
): Promise<boolean> {
  const id = queueNotification({
    kind: opts.kind || "client",
    target,
    text,
    buttons: opts.buttons,
    dedupeKey: opts.dedupeKey,
  });
  if (!id) return false;
  return deliverNotification(id);
}

/**
 * Сообщение администратору в MAX. Работает, если задан токен бота и MAX id
 * администратора (человек один раз написал боту — id видно в журнале).
 */
/** Все MAX-аккаунты администраторов: один или несколько через запятую. */
export function adminMaxIds(): string[] {
  const s = readSettings(["bot_admin_max_id", "bot_admin_max_ids"]);
  const list = [s.bot_admin_max_id, ...(s.bot_admin_max_ids || "").split(",")]
    .map((v) => String(v || "").trim())
    .filter(Boolean);
  return [...new Set(list)];
}

export async function notifyAdminMax(
  text: string,
  dedupeKey?: string,
  buttons?: MaxButton[][]
): Promise<boolean> {
  const s = readSettings(["bot_token", "bot_notify_admin"]);
  if (s.bot_notify_admin !== "1") return false;
  if (!s.bot_token && !process.env.MAX_BOT_TOKEN) return false;
  const ids = adminMaxIds();
  if (!ids.length) return false;

  let any = false;
  for (const adminId of ids) {
    // Дедупликация — отдельно на каждого админа.
    const key = dedupeKey ? `${dedupeKey}:${adminId}` : undefined;
    if (await sendClientMax({ userId: adminId }, text, { kind: "admin", dedupeKey: key, buttons })) any = true;
  }
  return any;
}

/** Сообщение сотруднику по его MAX-привязке (users.max_id). */
export async function notifyStaffMax(
  userId: number | null,
  text: string,
  opts: { kind?: string; dedupeKey?: string; buttons?: MaxButton[][] } = {}
): Promise<boolean> {
  if (!userId) return false;
  const s = readSettings(["bot_token"]);
  if (!s.bot_token && !process.env.MAX_BOT_TOKEN) return false;
  const row = sqlite
    .prepare("SELECT max_id FROM users WHERE id = ? AND active = 1")
    .get(userId) as { max_id: string | null } | undefined;
  if (!row?.max_id) return false;
  return sendClientMax(
    { userId: row.max_id },
    text,
    { kind: opts.kind || "staff", dedupeKey: opts.dedupeKey, buttons: opts.buttons }
  );
}

/** Сообщение клиенту по его MAX-привязке (если клиент писал боту). */
export async function notifyClient(
  clientId: number | null,
  text: string,
  opts: { buttons?: MaxButton[][]; dedupeKey?: string; kind?: string } = {}
): Promise<boolean> {
  if (!clientId) return false;
  const s = readSettings(["bot_token"]);
  if (!s.bot_token && !process.env.MAX_BOT_TOKEN) return false;
  const link = sqlite
    .prepare("SELECT l.max_user_id FROM bot_links l JOIN clients c ON c.phone = l.phone WHERE c.id = ?")
    .get(clientId) as { max_user_id: string } | undefined;
  if (!link?.max_user_id) return false;
  return sendClientMax(
    { userId: link.max_user_id },
    text,
    { kind: opts.kind || "client", dedupeKey: opts.dedupeKey, buttons: opts.buttons }
  );
}

/** Счётчики для страницы MAX-бота. */
export function outboxStats(): { pending: number; error: number; sent24: number } {
  const row = sqlite
    .prepare(
      `SELECT
         SUM(status = 'pending') AS pending,
         SUM(status = 'error') AS error,
         SUM(status = 'sent' AND sent_at >= datetime('now','localtime','-1 day')) AS sent24
       FROM notify_outbox`
    )
    .get() as { pending: number | null; error: number | null; sent24: number | null };
  return { pending: row.pending || 0, error: row.error || 0, sent24: row.sent24 || 0 };
}
