"use server";

import { sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { askAI } from "@/lib/ai";
import { readSettings } from "@/lib/settings";
import { WEEKDAYS } from "@/lib/date";
import { systemInsights } from "@/lib/insights";
import { parseAgentCommand, runAgentAction as runAgentActionLib, type AgentProposal } from "@/lib/agent";
import { setSettings } from "@/lib/settings";
import { notifyClient } from "@/lib/notify";
import { findFreeSlots } from "@/lib/slots";
import { offerFreedSlot } from "@/lib/waitlist";
import { logAction } from "@/lib/audit";
import { fmtDate, fmtTime, todayISO } from "@/lib/date";
import { money } from "@/lib/utils";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

function snapshot() {
  const one = (sql: string, ...args: unknown[]) =>
    (sqlite.prepare(sql).get(...(args as never[])) as { v: number } | undefined)?.v ?? 0;

  const active = sqlite
    .prepare(
      `SELECT o.number, o.status, c.name client, v.plate,
        COALESCE((SELECT SUM(qty*price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount total, o.paid,
        u.name master
       FROM orders o LEFT JOIN clients c ON c.id=o.client_id LEFT JOIN vehicles v ON v.id=o.vehicle_id
       LEFT JOIN users u ON u.id=o.master_id
       WHERE o.status IN ('new','in_progress','waiting','ready') ORDER BY o.id DESC LIMIT 15`
    )
    .all() as { number: string; status: string; client: string | null; plate: string | null; total: number; paid: number; master: string | null }[];

  const bookingsFor = (dayOffset: number) =>
    sqlite
      .prepare(
        `SELECT b.start_at, b.duration, b.post, b.status, c.name client, v.plate, s.name service, u.name master
         FROM bookings b LEFT JOIN clients c ON c.id=b.client_id LEFT JOIN vehicles v ON v.id=b.vehicle_id
         LEFT JOIN services s ON s.id=b.service_id LEFT JOIN users u ON u.id=b.master_id
         WHERE date(b.start_at)=date('now','localtime','${dayOffset >= 0 ? "+" : ""}${dayOffset} day')
           AND b.status NOT IN ('canceled') ORDER BY b.start_at`
      )
      .all() as {
      start_at: string;
      duration: number;
      post: number;
      status: string;
      client: string | null;
      plate: string | null;
      service: string | null;
      master: string | null;
    }[];

  const today = bookingsFor(0);
  const tomorrow = bookingsFor(1);
  const formatBooking = (b: (typeof today)[number]) =>
    `- ${b.start_at.slice(11, 16)} ${b.client || "клиент"} ${b.plate || ""} — ${b.service || "ремонт"} (пост ${b.post}, ${b.master || "мастер?"}, ${b.status})`;

  const services = sqlite
    .prepare("SELECT name, price FROM services WHERE active=1 ORDER BY price DESC LIMIT 12")
    .all() as { name: string; price: number }[];

  const masters = sqlite
    .prepare(
      `SELECT u.name, (SELECT COUNT(*) FROM orders o WHERE o.master_id=u.id AND o.status IN ('new','in_progress','waiting','ready')) busy
       FROM users u WHERE u.active=1 AND u.role='master'`
    )
    .all() as { name: string; busy: number }[];

  const d = new Date();
  const now = `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()} (${WEEKDAYS[(d.getDay() + 6) % 7]}) ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

  return [
    `Сейчас: ${now}`,
    `Выручка сегодня: ${one("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE date(created_at)=date('now','localtime')")} ₽`,
    `Выручка за месяц: ${one("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE date(created_at)>=date('now','localtime','start of month')")} ₽`,
    `Активных нарядов: ${one("SELECT COUNT(*) v FROM orders WHERE status IN ('new','in_progress','waiting','ready')")}`,
    `Долг клиентов: ${one("SELECT COALESCE(SUM(COALESCE((SELECT SUM(qty*price) FROM order_items i WHERE i.order_id=o.id),0)-o.discount-o.paid),0) v FROM orders o WHERE status NOT IN ('canceled')")} ₽`,
    `Клиентов: ${one("SELECT COUNT(*) v FROM clients")}, машин: ${one("SELECT COUNT(*) v FROM vehicles")}`,
    "",
    "Записи на сегодня:",
    ...(today.length ? today.map(formatBooking) : ["- нет"]),
    "",
    "Записи на завтра:",
    ...(tomorrow.length ? tomorrow.map(formatBooking) : ["- нет"]),
    "",
    "Активные наряды:",
    ...(active.length
      ? active.map((o) => `- №${o.number} ${o.client || ""} ${o.plate || ""}: ${o.status}, итого ${o.total} ₽, оплачено ${o.paid} ₽, мастер ${o.master || "—"}`)
      : ["- нет"]),
    "",
    "Мастера: " + masters.map((m) => `${m.name} (${m.busy} в работе)`).join(", "),
    "Прайс: " + services.map((s) => `${s.name} — ${s.price} ₽`).join("; "),
  ].join("\n");
}

/**
 * План на сегодня: сигналы из CRM пишутся правилами (lib/insights), а ИИ
 * только расставляет их по срочности и формулирует шаги. Цифры — из базы.
 */
export async function planForToday(): Promise<{ ok: boolean; answer?: string; error?: string }> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Ассистент доступен администратору" };
  // «Хорошо» — это не задача: в план идут только то, что требует действия.
  const list = systemInsights().filter((i) => i.level !== "good");
  if (!list.length) {
    return {
      ok: true,
      answer:
        "Срочных сигналов нет: долгов, зависших нарядов и пустых постов не видно.\n" +
        "Можно заняться развитием: рассылка «пора на ТО» и сбор отзывов дают записи без рекламы.",
    };
  }

  const s = readSettings(["org_name"]);
  const data = list
    .map((i) => `- [${i.level}] ${i.title}. ${i.detail}${i.action ? ` Следующий шаг: ${i.action}` : ""}`)
    .join("\n");
  const system = `Ты — управляющий автосервиса «${s.org_name}» и помогаешь администратору спланировать день.
Тебе дан список сигналов из CRM, он уже проверен по базе.
Составь план: не больше 4 пунктов, каждый одной строкой в виде «что сделать — зачем». Самые срочные сверху.
Опирайся только на эти сигналы: не придумывай цифры, клиентов и события, которых в них нет.
Пиши по-русски, без markdown, без вступлений.
Сигналы:
${data}`;

  const answer = await askAI(
    [
      { role: "system", content: system },
      { role: "user", content: "Что сделать сегодня в первую очередь?" },
    ],
    { temperature: 0.2, maxTokens: 500 }
  );
  if (!answer) {
    return { ok: false, error: "ИИ не ответил — проверьте модель в настройках. Сигналы выше собраны без ИИ и точны." };
  }
  return { ok: true, answer };
}

// ── Действия из сигналов агента ──────────────────────────────────────────────

function debtors(limit = 5) {
  return sqlite
    .prepare(
      `SELECT o.id, o.number, o.client_id,
              COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
       FROM orders o WHERE o.status <> 'canceled'
         AND COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid > 0.5
       ORDER BY due DESC LIMIT ?`
    )
    .all(limit) as { id: number; number: string; client_id: number | null; due: number }[];
}

/** Напомнить должникам об оплате в MAX (одно напоминание на наряд в сутки). */
export async function remindDebtors(): Promise<{ ok: boolean; sent: number; total: number; error?: string }> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, sent: 0, total: 0, error: "Напоминания рассылает администратор" };
  const today = todayISO();
  let sent = 0;
  const list = debtors(5);
  for (const o of list) {
    const ok = await notifyClient(
      o.client_id,
      `Здравствуйте! Напоминаем: по наряду № ${o.number} осталось оплатить ${money(Number(o.due))}.\n` +
        "Оплатить можно в сервисе при следующем визите. Если оплата уже прошла — просто проигнорируйте сообщение.",
      { kind: "debt-reminder", dedupeKey: `debt-reminder:${o.id}:${today}` }
    );
    if (ok) sent++;
  }
  logAction(me.id, "assistant.remind_debtors", "insight", undefined, { sent, total: list.length });
  revalidatePath("/assistant");
  return { ok: true, sent, total: list.length };
}

/** Предложить ближайшее свободное окно первому в листе ожидания. */
export async function offerFreeSlotAction(): Promise<{ ok: boolean; text: string }> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, text: "Предлагает администратор" };
  const slot = findFreeSlots({ days: 3, limit: 1 })[0];
  if (!slot) return { ok: false, text: "Свободных окон в ближайшие дни нет." };
  const startAt = `${slot.date}T${slot.time}`;
  const offered = await offerFreedSlot(startAt);
  logAction(me.id, "assistant.offer_slot", "booking", undefined, { startAt, offered });
  revalidatePath("/assistant");
  return {
    ok: offered,
    text: offered
      ? `Предложили ${fmtDate(startAt)}, ${fmtTime(startAt)} первому в листе ожидания.`
      : "Предложить некому: в листе ожидания нет клиентов с привязанным MAX.",
  };
}

/** 👍 / 👎 по сигналу: настройка приоритетов под конкретный сервис. */
export async function rateInsight(insightId: string, direction: "up" | "down"): Promise<{ ok: boolean }> {
  const me = await requireUser();
  sqlite
    .prepare("INSERT INTO insight_feedback (insight_id, direction, user_id) VALUES (?,?,?)")
    .run(String(insightId).slice(0, 60), direction, me.id);
  revalidatePath("/assistant");
  return { ok: true };
}

/** Цель по выручке на месяц — память агента для подсказок об отставании. */
export async function saveRevenueGoal(formData: FormData): Promise<void> {
  const me = await requireUser();
  if (me.role !== "admin") redirect("/assistant?error=rights");
  const value = Math.max(0, Math.min(100_000_000, Math.round(Number(formData.get("goal")) || 0)));
  setSettings({ revenue_goal_month: String(value) });
  logAction(me.id, "settings.revenue_goal", "setting", undefined, { value });
  revalidatePath("/assistant");
}

// ── Агент: разбор и выполнение команд (правила — в lib/agent.ts) ─────────────

export type { AgentProposal } from "@/lib/agent";

/** Если фраза похожа на команду — готовим действие, но не выполняем его. */
export async function proposeAgentAction(
  question: string
): Promise<{ ok: boolean; proposal?: AgentProposal }> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false };
  const proposal = parseAgentCommand(question);
  return proposal ? { ok: true, proposal } : { ok: false };
}

/** Выполнение только после подтверждения кнопкой в интерфейсе. */
export async function runAgentAction(
  proposal: AgentProposal
): Promise<{ ok: boolean; text: string }> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, text: "Выполнять действия может администратор" };
  const res = await runAgentActionLib(proposal, me.id);
  if (res.ok) {
    revalidatePath("/assistant");
    revalidatePath("/bookings");
  }
  return res;
}

export async function askAssistant(
  question: string,
  history: { role: "user" | "assistant"; content: string }[] = []
): Promise<{ ok: boolean; answer?: string; error?: string }> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Ассистент доступен администратору" };
  if (!question.trim()) return { ok: false, error: "Пустой вопрос" };

  // Лимит запросов: ключ ИИ owner'а не должен сгорать от случайного цикла.
  const limit = Math.max(1, Number(readSettings(["ai_daily_limit"]).ai_daily_limit) || 200);
  const used = (
    sqlite
      .prepare(
        "SELECT COUNT(*) c FROM audit_log WHERE user_id = ? AND action = 'assistant.ask' AND date(created_at) = date('now','localtime')"
      )
      .get(user.id) as { c: number }
  ).c;
  if (used >= limit) {
    return { ok: false, error: `Дневной лимит ${limit} вопросов исчерпан — продолжим завтра` };
  }

  const s = readSettings(["org_name", "org_phone", "work_start", "work_end"]);
  const system = `Ты — рабочий ассистент CRM автосервиса «${s.org_name}» (${s.org_phone || "телефон не указан"}). Часы работы ${s.work_start}–${s.work_end}.
Ты помогаешь администратору: отвечаешь на вопросы по записям, нарядам, деньгам и загрузке мастеров.
Не путай запись в календаре (визит клиента) и заказ-наряд (работы по автомобилю).
Статусы записей: new — новая, confirmed — подтверждена, done — выполнена, no_show — не приехал.
Опирайся ТОЛЬКО на данные ниже. Не придумывай статусы, мастеров и суммы, которых нет в данных.
Считай аккуратно, если просят сумму — сложи и покажи итог.
Пиши по-русски, коротко и по делу: 2–5 предложений или короткий список. Без markdown-таблиц.
Данные CRM:
${snapshot()}`;

  const messages = [
    { role: "system" as const, content: system },
    ...history.slice(-6),
    { role: "user" as const, content: question },
  ];

  const answer = await askAI(messages, { temperature: 0.2, maxTokens: 600 });
  if (!answer) {
    return {
      ok: false,
      error: `ИИ не ответил. Проверьте модель в настройках (${user.role === "admin" ? "Настройки → ИИ" : "обратитесь к администратору"}).`,
    };
  }
  logAction(user.id, "assistant.ask", "assistant");
  return { ok: true, answer };
}
