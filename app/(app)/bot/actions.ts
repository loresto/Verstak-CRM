"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { readSettings, setSettings } from "@/lib/settings";
import { aiPing } from "@/lib/ai";
import { maxMe, maxSend } from "@/lib/max";
import { runReminders, type ReminderResult } from "@/lib/reminders";
import { flushNotifications } from "@/lib/notify";
import { logAction } from "@/lib/audit";
import { digits } from "@/lib/utils";
import type { Result } from "@/app/(app)/clients/actions";

export async function saveBot(formData: FormData) {
  const me = await requireUser();
  if (me.role !== "admin") redirect("/bot?error=rights");

  const patch: Record<string, string> = {
    bot_enabled: formData.get("bot_enabled") ? "1" : "0",
    bot_notify_admin: formData.get("bot_notify_admin") ? "1" : "0",
    bot_admin_max_id: String(formData.get("bot_admin_max_id") || "").trim(),
    bot_persona: String(formData.get("bot_persona") || "").trim(),
    bot_reminder_hours: String(Math.min(48, Math.max(1, Number(formData.get("bot_reminder_hours")) || 2))),
    bot_rating: formData.get("bot_rating") ? "1" : "0",
  };
  const token = String(formData.get("bot_token") || "").trim();
  if (token) patch.bot_token = token;
  setSettings(patch);
  logAction(me.id, "bot.settings", undefined, undefined, { enabled: patch.bot_enabled });
  revalidatePath("/bot");
  redirect("/bot?saved=1");
}

export async function runRemindersNow(): Promise<ReminderResult & { ok: boolean }> {
  const me = await requireUser();
  if (me.role !== "admin") {
    return { ok: false, sent: 0, skipped: 0, failed: 0, messages: ["Только администратор"] };
  }
  const res = await runReminders();
  logAction(me.id, "bot.reminders", undefined, undefined, { sent: res.sent, failed: res.failed });
  revalidatePath("/bot");
  return { ok: true, ...res };
}

/** Ручной запуск очереди уведомлений: повторяет и «застрявшие» ошибки. */
export async function flushOutboxNow() {
  const me = await requireUser();
  if (me.role !== "admin") redirect("/bot?error=rights");
  const res = await flushNotifications(50, true);
  logAction(me.id, "bot.outbox", undefined, undefined, res);
  revalidatePath("/bot");
  redirect(`/bot?flushed=${res.sent}&failed=${res.failed}`);
}

export async function botCheck(): Promise<{
  max: { ok: boolean; name?: string; error?: string };
  ai: { ok: boolean; model: string; error?: string };
}> {
  await requireUser();
  const [max, ai] = await Promise.all([maxMe(), aiPing()]);
  return {
    max: {
      ok: max.ok,
      name: max.data?.name || max.data?.username,
      error: max.error || (max.ok ? undefined : `HTTP ${max.status || "?"}`),
    },
    ai,
  };
}

export async function sendBotTest(userId: string, text: string): Promise<Result> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Только администратор" };
  const res = await maxSend(null, userId, text || "Тест связи из Верстака");
  if (!res.ok) return { ok: false, error: res.error || `HTTP ${res.status}` };
  sqlite
    .prepare("INSERT INTO bot_messages (chat_id, direction, text) VALUES (?,?,?)")
    .run(userId, "out", text || "Тест связи из Верстака");
  revalidatePath("/bot");
  return { ok: true };
}

export async function unlinkBotLink(id: number): Promise<Result> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Только администратор" };
  sqlite.prepare("DELETE FROM bot_links WHERE id = ?").run(id);
  logAction(me.id, "bot.unlink", "bot_link", id);
  revalidatePath("/bot");
  return { ok: true };
}

export async function linkPhoneManually(formData: FormData): Promise<Result> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Только администратор" };
  const phone = digits(String(formData.get("phone") || "")).slice(-10);
  const maxUserId = String(formData.get("max_user_id") || "").trim();
  if (phone.length !== 10) return { ok: false, error: "Телефон из 10 цифр" };
  if (!maxUserId) return { ok: false, error: "Укажите MAX user_id" };

  const client = sqlite.prepare("SELECT id FROM clients WHERE phone = ?").get(phone);
  if (!client) return { ok: false, error: "Клиента с таким телефоном нет" };

  sqlite
    .prepare(
      `INSERT INTO bot_links (phone, max_user_id, name) VALUES (?,?,?)
       ON CONFLICT(phone) DO UPDATE SET max_user_id = excluded.max_user_id`
    )
    .run(phone, maxUserId, null);
  revalidatePath("/bot");
  return { ok: true };
}

