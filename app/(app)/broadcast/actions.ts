"use server";

import { revalidatePath } from "next/cache";
import { sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { maxSend } from "@/lib/max";
import { logAction } from "@/lib/audit";
import { BROADCAST_KINDS, broadcastRecipients, broadcastRecipientsByIds } from "@/lib/queries";
import { renderTemplate, type RenderContext } from "@/lib/broadcast";
import type { Result } from "@/app/(app)/clients/actions";

/** MAX не любит шквал сообщений — отправляем по одному с небольшой паузой. */
const BATCH_LIMIT = 120;
const PAUSE_MS = 80;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function orgContext() {
  const s = readSettings(["org_name", "org_phone", "org_address", "work_start", "work_end"]);
  return {
    orgName: s.org_name,
    phone: s.org_phone,
    address: s.org_address,
    hours: `${s.work_start}–${s.work_end}`,
  };
}

export type BroadcastResult = Result & { total?: number; sent?: number; failed?: number; skipped?: number };

export async function sendBroadcast(formData: FormData): Promise<BroadcastResult> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Рассылка доступна администратору" };

  const kind = String(formData.get("kind") || "ready") as (typeof BROADCAST_KINDS)[number]["value"];
  const template = String(formData.get("template") || "custom");
  const text = String(formData.get("text") || "").trim();
  if (!BROADCAST_KINDS.some((k) => k.value === kind)) return { ok: false, error: "Неизвестная аудитория" };
  if (text.length < 3) return { ok: false, error: "Текст сообщения пустой" };
  if (text.length > 3500) return { ok: false, error: "Слишком длинное сообщение (до 3500 символов)" };

  // Адресная рассылка из списка клиентов: фильтруем по выбранным id.
  const targetIds = String(formData.get("clients") || "")
    .split(",")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 500);
  const all = targetIds.length ? broadcastRecipientsByIds(targetIds) : broadcastRecipients(kind);
  if (!all.length) {
    return {
      ok: false,
      error: targetIds.length
        ? "У выбранных клиентов нет привязки к MAX-боту"
        : "Нет получателей: ни у одного клиента нет привязки к MAX-боту",
    };
  }
  const recipients = all.slice(0, BATCH_LIMIT);
  const skipped = all.length - recipients.length;
  const org = orgContext();

  const created = sqlite
    .prepare(
      "INSERT INTO broadcasts (kind, template, text, total, created_by) VALUES (?,?,?,?,?)"
    )
    .run(kind, template, text, recipients.length, me.id);
  const broadcastId = Number(created.lastInsertRowid);

  const addRecipient = sqlite.prepare(
    "INSERT INTO broadcast_recipients (broadcast_id, client_id, max_user_id, status, error) VALUES (?,?,?,?,?)"
  );
  const addMessage = sqlite.prepare(
    "INSERT INTO bot_messages (chat_id, direction, text) VALUES (?,?,?)"
  );

  let sent = 0;
  let failed = 0;
  for (const r of recipients) {
    const ctx: RenderContext = {
      name: r.client_name,
      car: r.car,
      plate: r.plate,
      orderNumber: r.order_number,
      total: r.total,
      status: r.status,
      ...org,
    };
    const message = renderTemplate(text, ctx);
    // В bot_links лежит MAX user_id (не chat_id) — отправляем напрямую пользователю.
    const res = await maxSend(r.max_user_id, null, message);
    if (res.ok) {
      sent++;
      addRecipient.run(broadcastId, r.client_id, r.max_user_id, "sent", null);
      addMessage.run(r.max_user_id, "out", message);
    } else {
      failed++;
      addRecipient.run(broadcastId, r.client_id, r.max_user_id, "failed", res.error || `HTTP ${res.status}`);
    }
    if (PAUSE_MS) await sleep(PAUSE_MS);
  }

  sqlite.prepare("UPDATE broadcasts SET sent = ?, failed = ? WHERE id = ?").run(sent, failed, broadcastId);
  logAction(me.id, "broadcast.send", "broadcast", broadcastId, { kind, sent, failed, skipped });
  revalidatePath("/broadcast");

  if (!sent) {
    return {
      ok: false,
      error: failed ? `MAX не принял ни одного сообщения (ошибок: ${failed})` : "Получателей нет",
      total: recipients.length,
      sent,
      failed,
      skipped,
    };
  }
  return { ok: true, total: recipients.length, sent, failed, skipped };
}

/** Отправить клиенту статус его машины по конкретному наряду. */
export async function sendCarStatus(orderId: number): Promise<Result> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Отправляет администратор" };

  const row = sqlite
    .prepare(
      `SELECT o.id, o.number, o.status, c.name AS client_name,
              b.max_user_id, v.plate, trim(coalesce(v.make,'') || ' ' || coalesce(v.model,'')) AS car,
              COALESCE((SELECT SUM(i.qty * i.price) FROM order_items i WHERE i.order_id = o.id), 0) - o.discount AS total
       FROM orders o
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       LEFT JOIN bot_links b ON b.phone = c.phone
       WHERE o.id = ?`
    )
    .get(orderId) as
    | {
        id: number;
        number: string;
        status: string;
        client_name: string | null;
        max_user_id: string | null;
        plate: string | null;
        car: string | null;
        total: number;
      }
    | undefined;

  if (!row) return { ok: false, error: "Наряд не найден" };
  if (!row.max_user_id) return { ok: false, error: "У клиента нет привязки к MAX-боту" };

  const org = orgContext();
  const text = renderTemplate(
    "{имя}, добрый день! Статус вашего автомобиля {авто}: {статус}.\nНаряд №{наряд}, итог {сумма} ₽.\nВопросы — {телефон}. {сервис}",
    {
      name: row.client_name || "",
      car: row.car,
      plate: row.plate,
      orderNumber: row.number,
      total: row.total,
      status: row.status,
      ...org,
    }
  );

  const res = await maxSend(row.max_user_id, null, text);
  if (!res.ok) return { ok: false, error: res.error || `MAX: HTTP ${res.status}` };

  sqlite.prepare("INSERT INTO bot_messages (chat_id, direction, text) VALUES (?,?,?)").run(row.max_user_id, "out", text);
  if (row.status === "ready") {
    sqlite.prepare("UPDATE orders SET notified_ready = 1 WHERE id = ?").run(orderId);
  }
  logAction(me.id, "broadcast.status", "order", orderId, { status: row.status });
  revalidatePath("/broadcast");
  return { ok: true };
}
