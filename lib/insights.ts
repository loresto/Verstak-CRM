/**
 * Анализ системы без ИИ: правила по базе CRM находят, что требует внимания,
 * и предлагают следующий шаг.
 *
 * Почему без ИИ: цифры и поводы должны быть точными и повторяемыми, а модель
 * может придумать сумму. ИИ получает готовый список сигналов и пишет по нему
 * план действий — так он остаётся агентом, но не источником фактов.
 *
 * Модуль общий для сайта и бота (дайджест владельцу), поэтому без server-only.
 */
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { revenueBetween } from "@/lib/payments";
import { lowStock } from "@/lib/stock";
import { waitingCount } from "@/lib/waitlist";
import { money } from "@/lib/utils";

export type InsightLevel = "danger" | "warning" | "info" | "good";

export type Insight = {
  id: string;
  level: InsightLevel;
  title: string;
  detail: string;
  /** Куда идти в CRM, чтобы исправить. */
  href?: string;
  /** Что сделать — короткая подсказка. */
  action?: string;
  /** Готовое действие прямо из карточки сигнала. */
  actionKey?: "remind-debt" | "offer-slot";
};

const LEVEL_WEIGHT: Record<InsightLevel, number> = { danger: 0, warning: 1, info: 2, good: 3 };

function num(sql: string, ...args: unknown[]): number {
  return Number((sqlite.prepare(sql).get(...(args as never[])) as { v: number } | undefined)?.v || 0);
}

function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function hhmm(minutes: number) {
  return `${Math.floor(minutes / 60)} ч`;
}

/** Долги по незакрытым нарядам: сумма и пара самых крупных. */
function debtInsight(): Insight | null {
  const row = sqlite
    .prepare(
      `SELECT o.number, c.name client,
              COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
       FROM orders o LEFT JOIN clients c ON c.id=o.client_id
       WHERE o.status <> 'canceled'
         AND COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid > 0.5
       ORDER BY due DESC LIMIT 3`
    )
    .all() as { number: string; client: string | null; due: number }[];
  if (!row.length) return null;
  const agg = sqlite
    .prepare(
      `SELECT COUNT(*) c, COALESCE(SUM(due),0) s FROM (
         SELECT COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
         FROM orders o WHERE o.status <> 'canceled'
       ) WHERE due > 0.5`
    )
    .get() as { c: number; s: number };
  const total = Number(agg.s);
  const count = Number(agg.c);
  return {
    id: "debt",
    level: total > 5000 ? "danger" : "warning",
    title: `Долги клиентов: ${money(total)}`,
    detail: `${count} нар. · ${row.map((r) => `№${r.number} ${r.client || ""} — ${money(Number(r.due))}`).join("; ")}`,
    href: "/orders",
    action: "Напомните в MAX и предложите оплату при выдаче",
    actionKey: "remind-debt",
  };
}

/** Записи без подтверждения: клиент может не приехать. */
function unconfirmedInsight(): Insight | null {
  const rows = sqlite
    .prepare(
      `SELECT b.start_at, c.name client FROM bookings b LEFT JOIN clients c ON c.id=b.client_id
       WHERE b.status = 'new'
         AND date(b.start_at) IN (date('now','localtime'), date('now','localtime','+1 day'))
         AND b.start_at >= datetime('now','localtime')
       ORDER BY b.start_at LIMIT 3`
    )
    .all() as { start_at: string; client: string | null }[];
  if (!rows.length) return null;
  return {
    id: "unconfirmed",
    level: "warning",
    title: `Не подтвердили визит: ${rows.length}`,
    detail: rows.map((r) => `${r.start_at.slice(11, 16)} ${r.client || "клиент"}`).join("; "),
    href: "/bookings",
    action: "Напоминание с кнопками уходит за пару часов, раньше — позвоните сами",
  };
}

/** Пустые посты: где ещё можно взять работу. */
function capacityInsight(): Insight | null {
  const s = readSettings(["work_start", "work_end"]);
  const parse = (v: string, fallback: number) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec((v || "").trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
  };
  const start = parse(s.work_start, 9 * 60);
  const end = parse(s.work_end, 20 * 60);
  const capacity = Math.max(0, (end - start) * 2); // два поста
  if (!capacity) return null;

  const booked = num(
    `SELECT COALESCE(SUM(duration),0) v FROM bookings
     WHERE date(start_at) = date('now','localtime','+1 day') AND status <> 'canceled'`
  );
  const free = capacity - booked;
  if (free < 240) return null;

  const count = num(
    "SELECT COUNT(*) v FROM bookings WHERE date(start_at) = date('now','localtime','+1 day') AND status <> 'canceled'"
  );
  const waiting = waitingCount();
  return {
    id: "capacity",
    level: free > capacity * 0.6 ? "warning" : "info",
    title: `Завтра свободно ${hhmm(free)} на постах`,
    detail: `Записей: ${count}${waiting ? `, в листе ожидания: ${waiting}` : ""}`,
    href: "/bookings",
    action: waiting
      ? "Предложите время из листа ожидания — окна уже есть"
      : "Рассылка по клиентам, кому пора на ТО, обычно даёт записи на такой день",
    ...(waiting ? { actionKey: "offer-slot" as const } : {}),
  };
}

/** Наряды, которые слишком долго висят. */
function stalledInsight(): Insight | null {
  const rows = sqlite
    .prepare(
      `SELECT o.number, c.name client, CAST(julianday('now','localtime') - julianday(o.created_at) AS INTEGER) days
       FROM orders o LEFT JOIN clients c ON c.id=o.client_id
       WHERE o.status IN ('new','in_progress','waiting')
         AND date(o.created_at) <= date('now','localtime','-3 day')
       ORDER BY o.created_at LIMIT 3`
    )
    .all() as { number: string; client: string | null; days: number }[];
  if (!rows.length) return null;
  return {
    id: "stalled",
    level: "warning",
    title: `Висят дольше 3 дней: ${rows.length} наряд(ов)`,
    detail: rows.map((r) => `№${r.number} ${r.client || ""} — ${r.days} дн.`).join("; "),
    href: "/orders",
    action: "Проверьте запчасти и статус: клиент ждёт звонка",
  };
}

/** Машины готовы, но их не забрали. */
function pickupInsight(): Insight | null {
  const rows = sqlite
    .prepare(
      `SELECT o.number, c.name client, v.plate,
              CAST(julianday('now','localtime') - julianday(o.created_at) AS INTEGER) days
       FROM orders o LEFT JOIN clients c ON c.id=o.client_id LEFT JOIN vehicles v ON v.id=o.vehicle_id
       WHERE o.status = 'ready' AND o.closed_at IS NULL
         AND date(o.created_at) <= date('now','localtime','-2 day')
       ORDER BY o.created_at LIMIT 3`
    )
    .all() as { number: string; client: string | null; plate: string | null; days: number }[];
  if (!rows.length) return null;
  return {
    id: "pickup",
    level: "info",
    title: `Ждут выдачи: ${rows.length}`,
    detail: rows.map((r) => `№${r.number} ${r.plate || r.client || ""} — ${r.days} дн.`).join("; "),
    href: "/orders",
    action: "Позвоните или отправьте напоминание: место на посту занято",
  };
}

/** Мастера без MAX: они не видят свои записи и не отмечают работы. */
function mastersInsight(): Insight | null {
  const rows = sqlite
    .prepare("SELECT name FROM users WHERE role = 'master' AND active = 1 AND (max_id IS NULL OR max_id = '') ORDER BY name")
    .all() as { name: string }[];
  if (!rows.length) return null;
  return {
    id: "masters-max",
    level: "warning",
    title: `Мастера без MAX: ${rows.length}`,
    detail: rows.map((r) => r.name).join(", "),
    href: "/bot",
    action: "Выдайте код в блоке «Мастера в MAX» — иначе уведомления и отметки работ не работают",
  };
}

/** Склад: что пора заказать. */
function stockInsight(): Insight | null {
  const low = lowStock();
  if (!low.length) return null;
  return {
    id: "stock",
    level: low.some((p) => p.stock <= 0) ? "danger" : "warning",
    title: low.some((p) => p.stock <= 0) ? `Закончились запчасти: ${low.filter((p) => p.stock <= 0).length}` : `Мало на складе: ${low.length}`,
    detail: low.slice(0, 4).map((p) => `${p.name} — ${p.stock} из ${p.min_qty}`).join("; "),
    href: "/catalog",
    action: "Закажите у поставщика, пока не пришла машина на эту работу",
  };
}

/** Неявки: сигнал, что подтверждений и напоминаний мало. */
function noShowInsight(): Insight | null {
  const total = num(
    "SELECT COUNT(*) v FROM bookings WHERE date(start_at) >= date('now','localtime','-30 day') AND status IN ('done','confirmed','no_show')"
  );
  const missed = num(
    "SELECT COUNT(*) v FROM bookings WHERE date(start_at) >= date('now','localtime','-30 day') AND status = 'no_show'"
  );
  if (total < 5) return null;
  const rate = Math.round((missed / total) * 100);
  if (rate < 10) {
    return {
      id: "no-show",
      level: "good",
      title: `Неявки ${rate}% за месяц`,
      detail: `Из ${total} визитов не приехали ${missed}`,
      href: "/bookings",
      action: "Подтверждения кнопками работают — продолжайте отмечать явку",
    };
  }
  return {
    id: "no-show",
    level: rate >= 20 ? "danger" : "warning",
    title: `Неявки ${rate}% за месяц`,
    detail: `Из ${total} визитов не приехали ${missed}`,
    href: "/bot",
    action: "Проверьте, уходят ли напоминания за 2 часа, и отмечайте no-show в календаре",
  };
}

/** ТО: кому пора напомнить. */
function maintenanceInsight(): Insight | null {
  const months = Math.max(1, Number(readSettings(["maint_months"]).maint_months) || 12);
  const count = num(
    `SELECT COUNT(*) v FROM vehicles v
     JOIN clients c ON c.id = v.client_id
     WHERE (SELECT MAX(date(o.closed_at)) FROM orders o WHERE o.vehicle_id = v.id AND o.status = 'closed') <= date('now','localtime','-${months} months')`
  );
  if (!count) return null;
  return {
    id: "maintenance",
    level: "info",
    title: `Пора на ТО: ${count} машин`,
    detail: `Последний визит был больше ${months} мес. назад`,
    href: "/maintenance",
    action: "Рассылка «пора на ТО» с кнопкой записи — самый предсказуемый поток записей",
  };
}

/** Выручка: сравнение последних 7 дней с предыдущими. */
function revenueInsight(): Insight | null {
  const day = 86_400_000;
  const to = new Date();
  const from = new Date(Date.now() - 6 * day);
  const prevTo = new Date(Date.now() - 7 * day);
  const prevFrom = new Date(Date.now() - 13 * day);
  const now = revenueBetween(localDate(from), localDate(to)).total;
  const prev = revenueBetween(localDate(prevFrom), localDate(prevTo)).total;
  if (!now && !prev) return null;
  if (prev < 1000) return null;
  const diff = Math.round(((now - prev) / prev) * 100);
  if (Math.abs(diff) < 15) return null;
  return {
    id: "revenue",
    level: diff < 0 ? "warning" : "good",
    title: `Выручка недели ${diff > 0 ? "+" : ""}${diff}% к прошлой`,
    detail: `${money(now)} против ${money(prev)}`,
    href: "/profit",
    action: diff < 0 ? "Посмотрите, какие работы просели, и предложите их постоянным клиентам" : "Хороший момент попросить отзывы у довольных клиентов",
  };
}

/** Цель по выручке на месяц: идём по плану или отстаём. */
function goalInsight(): Insight | null {
  const goal = Number(readSettings(["revenue_goal_month"]).revenue_goal_month) || 0;
  if (goal < 1000) return null;

  const now = new Date();
  const monthStart = `${localDate(now).slice(0, 7)}-01`;
  const earned = revenueBetween(monthStart, localDate(now)).total;
  const pct = Math.round((earned / goal) * 100);
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = Math.max(0, daysInMonth - now.getDate() + 1);
  const pace = Math.round((now.getDate() / daysInMonth) * 100);
  const planGap = Math.max(0, Math.round(goal * (pace / 100) - earned));
  const left = Math.max(0, goal - earned);

  if (pct >= 100) {
    return {
      id: "goal",
      level: "good",
      title: `План месяца выполнен: ${pct}%`,
      detail: `${money(earned)} из ${money(goal)}`,
      href: "/profit",
      action: "Можно поднять план или взяться за отзывы и повторные визиты",
    };
  }

  return {
    id: "goal",
    level: planGap > 0 ? (planGap > goal * 0.15 ? "warning" : "info") : "good",
    title: `План месяца: ${pct}% (${money(earned)} из ${money(goal)})`,
    detail:
      `${planGap > 0 ? `Отстаём от графика на ${money(planGap)}. ` : "Идём по графику. "}` +
      `Осталось ${money(left)}${daysLeft ? `, это ${money(Math.round(left / daysLeft))} в день` : ""}`,
    href: "/profit",
    action: planGap > 0 ? "Заполните свободные окна и напомните должникам — это самые быстрые деньги" : undefined,
  };
}

/** Обратная связь: 👍 поднимает сигнал, два 👎 опускают его вниз и скрывают. */
function feedbackScores(): Map<string, { up: number; down: number }> {
  const out = new Map<string, { up: number; down: number }>();
  try {
    const rows = sqlite
      .prepare(
        `SELECT insight_id, SUM(direction = 'up') up, SUM(direction = 'down') down
         FROM insight_feedback GROUP BY insight_id`
      )
      .all() as { insight_id: string; up: number; down: number }[];
    for (const r of rows) out.set(r.insight_id, { up: Number(r.up) || 0, down: Number(r.down) || 0 });
  } catch {
    /* таблицы ещё нет до миграции */
  }
  return out;
}

/** Весь список сигналов, самые важные первыми. */
export function systemInsights(): Insight[] {
  const list = [
    debtInsight(),
    stalledInsight(),
    unconfirmedInsight(),
    stockInsight(),
    mastersInsight(),
    noShowInsight(),
    capacityInsight(),
    pickupInsight(),
    maintenanceInsight(),
    goalInsight(),
    revenueInsight(),
  ].filter((x): x is Insight => Boolean(x));

  const scores = feedbackScores();
  return list
    .filter((i) => {
      const f = scores.get(i.id);
      // Два 👎 и больше — сигнал шумит, убираем из выдачи.
      return !(f && f.down >= 2 && f.down > f.up);
    })
    .sort((a, b) => {
      const fa = scores.get(a.id);
      const fb = scores.get(b.id);
      const wa = LEVEL_WEIGHT[a.level] - (fa ? fa.up - fa.down * 2 : 0);
      const wb = LEVEL_WEIGHT[b.level] - (fb ? fb.up - fb.down * 2 : 0);
      return wa - wb;
    });
}

/** Короткие подсказки для дайджеста владельцу в MAX. */
export function agentHints(limit = 3): string[] {
  return systemInsights()
    .filter((i) => i.level === "danger" || i.level === "warning")
    .slice(0, limit)
    .map((i) => `${i.level === "danger" ? "⛔" : "⚠️"} ${i.title} — ${i.action || i.detail}`);
}
