import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import tls from "node:tls";
import { readSettings } from "@/lib/settings";

export const MAX_API = "https://platform-api2.max.ru";

const CA = ["russian_trusted_root_ca.pem", "russian_trusted_sub_ca.pem"]
  .map((f) => path.join(process.cwd(), "certs", f))
  .filter((f) => fs.existsSync(f))
  .map((f) => fs.readFileSync(f, "utf8"));

// У MAX сертификаты Минцифры: доверяем и системным корням, и российским.
const TRUST = (() => {
  try {
    return [...(tls.rootCertificates || []), ...CA];
  } catch {
    return CA;
  }
})();

// Пул соединений не держим: сеть до MAX рвёт простаивающие TLS-сокеты, и
// переиспользованный «мёртвый» сокет валит отправку ответа (socket hang up).
const MAX_AGENT = new https.Agent({ keepAlive: false });

export function maxToken() {
  return (process.env.MAX_BOT_TOKEN || readSettings(["bot_token"]).bot_token || "").trim();
}

export type MaxResult<T = Record<string, unknown>> = {
  ok: boolean;
  status?: number;
  data: T;
  error?: string;
};

export function maxRequest<T = Record<string, unknown>>(
  method: string,
  urlPath: string,
  body?: unknown,
  timeoutMs = 15000
): Promise<MaxResult<T>> {
  const token = maxToken();
  if (!token) return Promise.resolve({ ok: false, data: {} as T, error: "Не задан токен MAX" });

  return new Promise((resolve) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = https.request(
      new URL(MAX_API + urlPath),
      {
        method,
        agent: MAX_AGENT,
        ...(TRUST.length ? { ca: TRUST } : {}),
        headers: {
          Authorization: token,
          ...(payload
            ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) }
            : {}),
        },
        timeout: timeoutMs,
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve({
              ok: (res.statusCode || 500) < 300,
              status: res.statusCode,
              data: JSON.parse(data || "{}") as T,
            });
          } catch {
            resolve({ ok: false, status: res.statusCode, data: {} as T, error: data.slice(0, 300) });
          }
        });
      }
    );
    req.on("error", (e) => resolve({ ok: false, data: {} as T, error: e.message }));
    req.on("timeout", () => {
      req.destroy();
      resolve({ ok: false, data: {} as T, error: "timeout" });
    });
    if (payload) req.write(payload);
    req.end();
  });
}

export function maxSend(userId: string | number | null, chatId: string | number | null, text: string) {
  const qs = chatId ? `?chat_id=${encodeURIComponent(String(chatId))}` : `?user_id=${encodeURIComponent(String(userId))}`;
  return maxRequest("POST", `/messages${qs}`, { text: String(text).slice(0, 3900) });
}

/** Кнопка inline-клавиатуры MAX: callback (свой payload) или ссылка (url). */
export type MaxButton =
  | { type: "callback"; text: string; payload: string; url?: never }
  | { type: "link"; text: string; url: string; payload?: never }
  | { type: "request_contact"; text: string; payload?: never; url?: never };

/** MAX обрезает клавиатуру после 12 рядов — держим запас под постоянное меню. */
const MAX_KB_ROWS = 12;

/** Ошибки сборки не должны валить всё сообщение с 400: чистим ряды до отправки. */
function sanitizeButtons(buttons: MaxButton[][]): MaxButton[][] {
  if (!Array.isArray(buttons)) return [];
  const rows: MaxButton[][] = [];
  for (const row of buttons) {
    if (!Array.isArray(row)) continue;
    const clean = row
      .filter((b): b is MaxButton => {
        if (!b || typeof b !== "object" || typeof b.text !== "string" || !b.text) return false;
        if (b.type === "link") return typeof b.url === "string" && Boolean(b.url);
        if (b.type === "request_contact") return true;
        return b.type === "callback" && typeof b.payload === "string" && Boolean(b.payload);
      })
      .map((b) => ({ ...b, text: b.text.slice(0, 60) }));
    if (clean.length) rows.push(clean);
  }
  return rows.slice(0, MAX_KB_ROWS);
}

/** Тело сообщения: текст + необязательная inline-клавиатура. */
function messageBody(text: string, buttons: MaxButton[][], clearButtons = false): Record<string, unknown> {
  const payload: Record<string, unknown> = { text: String(text).slice(0, 3900) };
  const clean = sanitizeButtons(buttons);
  // attachments: [] очищает кнопки, отсутствие поля — оставляет прежние.
  if (clean.length) payload.attachments = [{ type: "inline_keyboard", payload: { buttons: clean } }];
  else if (clearButtons) payload.attachments = [];
  return payload;
}

/**
 * Отправка сообщения с inline-кнопками (карточками).
 * Повторяем один раз при 429/5xx и при сетевом сбое (статуса нет): ответ
 * клиенту терять нельзя — «бот молчит» чаще всего именно такой обрыв.
 */
export function maxSendButtons(
  userId: string | number | null,
  chatId: string | number | null,
  text: string,
  buttons: MaxButton[][]
): Promise<MaxResult> {
  const qs = chatId ? `?chat_id=${encodeURIComponent(String(chatId))}` : `?user_id=${encodeURIComponent(String(userId))}`;
  const payload = messageBody(text, buttons);

  const send = () => maxRequest("POST", `/messages${qs}`, payload);
  // Сеть до MAX рвёт TLS в большинстве попыток (сбои связи/DPI), поэтому
  // сетевой сбой повторяем несколько раз с нарастающей паузой — иначе ответ
  // теряется и бот выглядит молчащим.
  return (async () => {
    let result = await send();
    for (let attempt = 0; attempt < 3 && !result.ok; attempt++) {
      const retryable =
        !result.status || result.status === 429 || (result.status >= 500 && result.status < 600);
      if (!retryable) return result;
      await new Promise((res) => setTimeout(res, 700 * (attempt + 1)));
      result = await send();
    }
    return result;
  })();
}

/**
 * Правка своего сообщения: PUT /messages?message_id=…
 * Сообщения с кнопками MAX разрешает править без ограничения по сроку давности,
 * поэтому панель бота остаётся «живой» сколько угодно.
 */
export function maxEditMessage(
  messageId: string | number,
  text: string,
  buttons: MaxButton[][]
): Promise<MaxResult> {
  return maxRequest(
    "PUT",
    `/messages?message_id=${encodeURIComponent(String(messageId))}`,
    messageBody(text, buttons, true)
  );
}

/** Удаление сообщения бота (MAX: не больше двух удалений в секунду на диалог). */
export function maxDeleteMessage(messageId: string | number) {
  return maxRequest("DELETE", `/messages?message_id=${encodeURIComponent(String(messageId))}`);
}

/** id отправленного сообщения: по нему меню удаляется вместе с прошлым ответом. */
export function sentMessageId(result: MaxResult): string | null {
  const data = result.data as { message?: { body?: { mid?: string | number } } };
  const mid = data.message?.body?.mid;
  return mid ? String(mid) : null;
}

/** Нажатие inline-кнопки приходит отдельным обновлением, а не сообщением. */
export type MaxCallback = {
  callback_id?: string;
  user?: { user_id?: number; name?: string };
  payload?: string;
  message?: { recipient?: { chat_id?: number } };
};

/**
 * Ответ на нажатие callback-кнопки. MAX его ждёт: без ответа пользователь
 * видит «ничего не происходит» (так делал и старый CRM).
 */
export function maxAnswerCallback(callbackId: string, text?: string) {
  // MAX требует непустое тело ответа: `{}` валит запрос с 400, и нажатие кнопки
  // остаётся без подтверждения. Одноразовое уведомление закрывает индикатор ожидания
  // и не перезаписывает само сообщение с меню.
  const body: Record<string, unknown> = { notification: String(text || "Принято").slice(0, 200) };
  return maxRequest("POST", `/answers?callback_id=${encodeURIComponent(callbackId)}`, body);
}

export type MaxUpdate = {
  update_type: string;
  timestamp: number;
  /** bot_started: человек нажал «Начать»/«Старт» в профиле бота. */
  user?: { user_id?: number; name?: string; username?: string };
  payload?: string;
  callback?: MaxCallback;
  message?: {
    sender?: { user_id: number; name?: string; username?: string };
    recipient?: { chat_id: number; chat_type?: string };
    body?: { mid?: string; seq?: number; text?: string; attachments?: unknown[] };
  };
};

/** Получить одно сообщение по его id (нужно, если long polling не вернул тело). */
export async function maxGetMessage(messageId: string | number) {
  return maxRequest<{ message?: { body?: { text?: string; attachments?: unknown[] } } }>(
    "GET",
    `/messages/${encodeURIComponent(String(messageId))}`
  );
}

export async function maxUpdates(marker?: number | string, timeout = 30) {
  const qs = new URLSearchParams();
  qs.set("timeout", String(timeout));
  // message_callback — нажатия inline-кнопок (карточек) в чате.
  qs.set("types", "message_created,message_callback");
  if (marker !== undefined && marker !== null) qs.set("marker", String(marker));
  return maxRequest<{ updates?: MaxUpdate[]; marker?: number | string }>(
    "GET",
    `/updates?${qs}`,
    undefined,
    (timeout + 10) * 1000
  );
}

export async function maxMe() {
  return maxRequest<{ user_id?: number; name?: string; username?: string }>("GET", "/me");
}

/**
 * Pull full-fidelity MAX updates from the existing authenticated webhook relay.
 * MAX does not deliver events through GET /updates while a webhook subscription
 * is active, and the relay preserves message bodies that long polling omits.
 */
export async function relayUpdates(
  since: number,
  pullToken: string,
  baseURL = "https://site-08326f971b894ac39afa9f4ca6ef44af.freebuff.page"
): Promise<{ ok: boolean; status?: number; error?: string; data: { last?: number; events?: { id: number; update: MaxUpdate }[] } }> {
  const base = baseURL.replace(/\/+$/, "");
  return new Promise((resolve) => {
    const req = https.request(
      new URL(`${base}/pull?since=${encodeURIComponent(String(since))}&limit=50`),
      { method: "GET", headers: { Authorization: `Bearer ${pullToken}` }, timeout: 10000 },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          try {
            const parsed = JSON.parse(data) as { last?: number; error?: string; events?: { id: number; update: MaxUpdate }[] };
            resolve({ ok: (res.statusCode || 500) < 300, status: res.statusCode, data: parsed });
          } catch {
            resolve({ ok: false, status: res.statusCode, error: "Relay returned invalid JSON", data: {} });
          }
        });
      }
    );
    req.on("error", (error) => resolve({ ok: false, error: error.message, data: {} }));
    req.on("timeout", () => {
      req.destroy();
      resolve({ ok: false, error: "timeout", data: {} });
    });
    req.end();
  });
}
