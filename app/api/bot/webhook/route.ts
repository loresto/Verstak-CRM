import crypto from "node:crypto";
import { handleUpdate } from "@/lib/bot/core";
import type { MaxUpdate } from "@/lib/max";

/** Сравнение секретов за постоянное время. */
function sameSecret(given: string, expected: string) {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Приём сообщений MAX через webhook (когда бот развёрнут на сервере).
 * Локально используется long polling: npm run bot.
 *
 * Без MAX_WEBHOOK_SECRET маршрут выключен: он открыт без авторизации, поэтому
 * «нет секрета» = «не принимаем данные», а не «пропускаем всех».
 */
export async function POST(req: Request) {
  const secret = (process.env.MAX_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    return Response.json({ ok: false, error: "webhook disabled" }, { status: 503 });
  }
  // MAX присылает секрет из подписки в X-Max-Bot-Api-Secret;
  // x-max-secret оставляем для ручных проверок curl-ом.
  const given =
    req.headers.get("x-max-bot-api-secret") || req.headers.get("x-max-secret") || "";
  if (!sameSecret(given, secret)) {
    return Response.json({ ok: false }, { status: 403 });
  }

  let body: { updates?: MaxUpdate[] } | MaxUpdate;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "bad json" }, { status: 400 });
  }

  const updates = Array.isArray((body as { updates?: MaxUpdate[] }).updates)
    ? (body as { updates: MaxUpdate[] }).updates
    : [body as MaxUpdate];

  for (const u of updates) {
    try {
      await handleUpdate(u);
    } catch (e) {
      console.error("webhook update:", e);
    }
  }
  return Response.json({ ok: true });
}
