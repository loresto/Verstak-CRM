/**
 * Ответы MAX-бота в диалоге.
 *
 * Раньше бот правил одно и то же сообщение на диалог, и ответы появлялись
 * где-то вверху истории — человек видел «пустой чат». Теперь каждый ответ уходит
 * новым сообщением вниз, как в обычном мессенджере. id последнего ответа
 * запоминается: по нему видно, куда ушла панель, если понадобится разбор.
 */
import { sqlite } from "@/lib/db";
import { maxSendButtons, sentMessageId, type MaxButton, type MaxResult } from "@/lib/max";

export type BotMode = "client" | "admin" | "master";

const MODES: BotMode[] = ["client", "admin", "master"];

type PanelRow = {
  max_user_id: string;
  chat_id: string;
  message_id: string | null;
  mode: string;
  updated_at: string;
};

export function panelRow(userId: string): PanelRow | undefined {
  return sqlite
    .prepare("SELECT max_user_id, chat_id, message_id, mode, updated_at FROM bot_panel WHERE max_user_id = ?")
    .get(String(userId)) as PanelRow | undefined;
}

/** Сохранённый режим диалога: клиент / админ / мастер. */
export function panelMode(userId: string): BotMode {
  const mode = panelRow(userId)?.mode;
  return MODES.includes(mode as BotMode) ? (mode as BotMode) : "client";
}

export function setPanelMode(userId: string, chatId: string, mode: BotMode) {
  sqlite
    .prepare(
      `INSERT INTO bot_panel (max_user_id, chat_id, mode, updated_at)
       VALUES (?,?,?,datetime('now','localtime'))
       ON CONFLICT(max_user_id) DO UPDATE SET
         chat_id = excluded.chat_id,
         mode = excluded.mode`
    )
    .run(String(userId), String(chatId), mode);
}

function remember(userId: string, chatId: string, messageId: string) {
  sqlite
    .prepare(
      `INSERT INTO bot_panel (max_user_id, chat_id, message_id, updated_at)
       VALUES (?,?,?,datetime('now','localtime'))
       ON CONFLICT(max_user_id) DO UPDATE SET
         chat_id = excluded.chat_id,
         message_id = excluded.message_id,
         updated_at = excluded.updated_at`
    )
    .run(String(userId), String(chatId), messageId);
}

/**
 * Ответ в чат: новое сообщение с кнопками. userId нужен, чтобы помнить,
 * в какой чат ушёл последний ответ (для разбора и диагностики).
 */
export async function renderPanel(args: {
  chatId: string;
  userId?: string;
  text: string;
  rows: MaxButton[][];
}): Promise<MaxResult> {
  const { chatId, text, rows } = args;
  const userId = args.userId ? String(args.userId) : "";

  let sent = await maxSendButtons(null, chatId, text, rows);
  if (!sent.ok && sent.status === 404 && userId) {
    // Чат недоступен (MAX иногда закрывает доступ к чату) — пишем в личку.
    sent = await maxSendButtons(userId, null, text, rows);
  }

  const mid = sentMessageId(sent);
  if (mid && userId) remember(userId, chatId, mid);
  if (!sent.ok) {
    // Логируем без текста сообщения: нужен только ответ MAX API.
    console.error(
      "MAX панель: отправка не удалась —",
      sent.status || "",
      sent.error || JSON.stringify(sent.data).slice(0, 200)
    );
  }
  return sent;
}
