/**
 * Админ-меню в MAX-боте: сводка по сервису по кнопке.
 * Показывается только тому MAX-аккаунту, чей id указан в настройках
 * «MAX ID администратора». Все разделы приходят одной обновляемой панелью.
 */
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { debts as debtRows, revenueMonth, revenueToday } from "@/lib/payments";
import { lowStock } from "@/lib/stock";
import { waitingCount } from "@/lib/waitlist";
import { fmtDate, fmtTime } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import type { MaxButton } from "@/lib/max";

/** Посты, как в lib/slots.ts (там POSTS = [1, 2]). */
const POSTS = [1, 2];

export const ADMIN_SECTIONS: Record<string, string> = {
  "записи сегодня": "today",
  "записи завтра": "tomorrow",
  "готовы к выдаче": "ready",
  "наряды в работе": "work",
  "долги": "debt",
  "выручка": "revenue",
  "свободные окна": "slots",
  "без мастера": "unassigned",
  "склад": "stock",
  "заказы": "waitlist",
  "админка приём": "m_bookings",
  "админка прием": "m_bookings",
  "админка наряды": "m_orders",
  "админка деньги": "m_money",
};

/**
 * Кнопки админ-меню по разделам: главное меню из четырёх блоков вместо
 * стены из двенадцати кнопок. Из любого раздела — возврат в главное.
 */
const ADMIN_BACK: MaxButton[] = [{ type: "callback", text: "⬅️ Админ-меню", payload: "cmd:админка" }];

const ADMIN_MENUS: Record<string, MaxButton[][]> = {
  panel: [
    [
      { type: "callback", text: "📅 Приём", payload: "cmd:админка приём" },
      { type: "callback", text: "🔧 Наряды", payload: "cmd:админка наряды" },
    ],
    [
      { type: "callback", text: "💰 Деньги", payload: "cmd:админка деньги" },
      { type: "callback", text: "📦 Склад", payload: "cmd:склад" },
    ],
    [{ type: "callback", text: "🔄 Обновить", payload: "cmd:админка" }],
    [{ type: "callback", text: "⬅️ Меню клиента", payload: "cmd:клиент" }],
  ],
  bookings: [
    [
      { type: "callback", text: "Сегодня", payload: "cmd:записи сегодня" },
      { type: "callback", text: "Завтра", payload: "cmd:записи завтра" },
    ],
    [
      { type: "callback", text: "Свободные окна", payload: "cmd:свободные окна" },
      { type: "callback", text: "Лист ожидания", payload: "cmd:заказы" },
    ],
    ADMIN_BACK,
  ],
  orders: [
    [
      { type: "callback", text: "Готовы к выдаче", payload: "cmd:готовы к выдаче" },
      { type: "callback", text: "В работе", payload: "cmd:наряды в работе" },
    ],
    [{ type: "callback", text: "Без мастера", payload: "cmd:без мастера" }],
    ADMIN_BACK,
  ],
  money: [
    [
      { type: "callback", text: "Выручка", payload: "cmd:выручка" },
      { type: "callback", text: "Долги", payload: "cmd:долги" },
    ],
    ADMIN_BACK,
  ],
};

/** К какому меню вернуть после конкретного раздела. */
const MENU_OF: Record<string, string> = {
  panel: "panel",
  m_bookings: "bookings",
  today: "bookings",
  tomorrow: "bookings",
  slots: "bookings",
  waitlist: "bookings",
  m_orders: "orders",
  ready: "orders",
  work: "orders",
  unassigned: "orders",
  m_money: "money",
  debt: "money",
  revenue: "money",
  stock: "panel",
};

export function adminRows(section: string): MaxButton[][] {
  return ADMIN_MENUS[MENU_OF[section] || "panel"];
}

export function isAdminUser(userId: string, adminId: string | undefined) {
  return Boolean(adminId) && String(userId) === String(adminId).trim();
}

/** Команда администратора или null, если текст — не про админку. */
export function adminSection(text: string): string | null {
  const key = text.trim().toLowerCase();
  if (key === "админка" || key === "админ-меню" || key === "меню админа") return "panel";
  return ADMIN_SECTIONS[key] ?? null;
}

function bookingsOf(day: "today" | "tomorrow"): string {
  const dateExpr = day === "today" ? "date('now','localtime')" : "date('now','localtime','+1 day')";
  const rows = sqlite
    .prepare(
      `SELECT b.start_at, b.post, b.status, c.name client, c.phone, s.name service
       FROM bookings b
       LEFT JOIN clients c ON c.id = b.client_id
       LEFT JOIN services s ON s.id = b.service_id
       WHERE date(b.start_at) = ${dateExpr} AND b.status <> 'canceled'
       ORDER BY b.start_at`
    )
    .all() as { start_at: string; post: number; status: string; client: string | null; phone: string | null; service: string | null }[];

  const title = day === "today" ? "Сегодня" : "Завтра";
  if (!rows.length) return `${title}: записей нет.`;
  return (
    `${title} (${rows.length}):\n` +
    rows
      .map(
        (r) =>
          `${fmtTime(r.start_at)} · пост ${r.post} · ${r.client || "клиент"}${r.phone ? ` (${fmtPhone(r.phone)})` : ""} — ${r.service || "ремонт"}`
      )
      .join("\n")
  );
}

function ordersByStatus(status: "ready" | "in_progress"): string {
  const rows = sqlite
    .prepare(
      `SELECT o.number, o.status, c.name client, v.plate,
              COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
       FROM orders o
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       WHERE o.status = ?
       ORDER BY o.id DESC LIMIT 10`
    )
    .all(status) as { number: string; client: string | null; plate: string | null; due: number }[];

  if (!rows.length) {
    return status === "ready" ? "Нарядов, готовых к выдаче, нет." : "Нарядов в работе нет.";
  }
  const head = status === "ready" ? `Готовы к выдаче (${rows.length}):` : `В работе (${rows.length}):`;
  return (
    head +
    "\n" +
    rows
      .map(
        (r) =>
          `№ ${r.number} · ${r.client || "клиент"}${r.plate ? `, ${r.plate}` : ""}${r.due > 0.5 ? ` · к оплате ${money(r.due)}` : ""}`
      )
      .join("\n")
  );
}

function debts(): string {
  const rows = debtRows(10);
  if (!rows.length) return "Долгов по нарядам нет.";
  const total = rows.reduce((s, r) => s + r.due, 0);
  return (
    `Долги по нарядам — ${money(total)} (${rows.length}):\n` +
    rows
      .map((r) => `№ ${r.number} · ${r.client || "клиент"}${r.plate ? `, ${r.plate}` : ""} — ${money(r.due)}`)
      .join("\n")
  );
}

function revenue(): string {
  const today = revenueToday();
  const month = revenueMonth();
  const avg = today.count ? today.total / today.count : 0;

  return [
    `Выручка за сегодня: ${money(today.total)} · платежей ${today.count}${today.count ? ` · средний платёж ${money(avg)}` : ""}`,
    `За месяц: ${money(month.total)} · платежей ${month.count}`,
    "Считается по фактическим платежам (касса, карта, перевод).",
  ].join("\n");
}

function stockSection(): string {
  const low = lowStock();
  if (!low.length) return "Склад в порядке: остатки выше минимума.";
  return (
    `Мало на складе (${low.length}):\n` +
    low
      .map(
        (p) =>
          `• ${p.name} — остаток ${p.stock}, минимум ${p.min_qty}${p.supplier ? ` (${p.supplier})` : ""}${p.ordered_at ? " · заказ отправлен" : ""}`
      )
      .join("\n")
  );
}

function waitlistSection(): string {
  const rows = sqlite
    .prepare("SELECT name, phone, date_from, created_at FROM booking_waitlist WHERE status = 'waiting' ORDER BY id LIMIT 10")
    .all() as { name: string | null; phone: string | null; date_from: string | null; created_at: string }[];
  if (!rows.length) return "Лист ожидания пуст.";
  return (
    `В листе ожидания (${waitingCount()}):\n` +
    rows
      .map(
        (r) =>
          `• ${r.name || "клиент"}${r.phone ? ` (${fmtPhone(r.phone)})` : ""}${r.date_from ? ` · с ${fmtDate(r.date_from)}` : ""}`
      )
      .join("\n")
  );
}

function hhmm(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function parseHHMM(value: string | undefined, fallback: number) {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || "").trim());
  if (!m) return fallback;
  return Math.min(23 * 60 + 59, Number(m[1]) * 60 + Number(m[2]));
}

function overlaps(aStart: number, aDur: number, bStart: number, bDur: number) {
  return aStart < bStart + bDur && aStart + aDur > bStart;
}

/** Свободные окна на сегодня: часы работы, занятость постов, без прошедшего времени. */
function freeSlots(): string {
  const s = readSettings(["work_start", "work_end", "slot_min"]);
  const step = Math.min(60, Math.max(5, Number(s.slot_min) || 30));
  const workStart = parseHHMM(s.work_start, 9 * 60);
  const workEnd = parseHHMM(s.work_end, 20 * 60);

  const busy = sqlite
    .prepare(
      `SELECT start_at, duration, post FROM bookings
       WHERE date(start_at) = date('now','localtime') AND status <> 'canceled'`
    )
    .all() as { start_at: string; duration: number; post: number }[];

  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const free: string[] = [];
  for (let t = workStart; t + step <= workEnd; t += step) {
    if (t < nowMin) continue;
    const busyTimes = busy
      .filter((b) => Number.isFinite(b.post) && POSTS.includes(b.post))
      .filter((b) => {
        const start = Number(b.start_at.slice(11, 13)) * 60 + Number(b.start_at.slice(14, 16));
        return overlaps(t, step, start, Number(b.duration) || 60);
      });
    if (busyTimes.length < POSTS.length) free.push(hhmm(t));
  }

  if (!free.length) return "На сегодня свободных окон не осталось.";
  return `Свободно сегодня (${free.length}): ${free.slice(0, 12).join(", ")}${free.length > 12 ? "…" : ""}`;
}

function unassigned(): string {
  const rows = sqlite
    .prepare(
      `SELECT o.number, o.status, c.name client, v.plate, o.created_at
       FROM orders o
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       WHERE o.status IN ('new','in_progress') AND o.master_id IS NULL
       ORDER BY o.id DESC LIMIT 10`
    )
    .all() as { number: string; status: string; client: string | null; plate: string | null; created_at: string }[];

  if (!rows.length) return "Все активные наряды назначены мастерам.";
  return (
    `Без мастера (${rows.length}):\n` +
    rows
      .map(
        (r) =>
          `№ ${r.number} · ${r.client || "клиент"}${r.plate ? `, ${r.plate}` : ""} · ${r.status === "new" ? "новый" : "в работе"} · от ${fmtDate(r.created_at)}`
      )
      .join("\n")
  );
}

/** Текст сводки: "panel" — общая картина, дальше — конкретный раздел. */
export function adminText(section: string): string {
  if (section === "today") return bookingsOf("today");
  if (section === "tomorrow") return bookingsOf("tomorrow");
  if (section === "ready") return ordersByStatus("ready");
  if (section === "work") return ordersByStatus("in_progress");
  if (section === "debt") return debts();
  if (section === "revenue") return revenue();
  if (section === "slots") return freeSlots();
  if (section === "unassigned") return unassigned();
  if (section === "stock") return stockSection();
  if (section === "waitlist") return waitlistSection();
  if (section === "m_bookings") return [bookingsOf("today"), "", bookingsOf("tomorrow")].join("\n");
  if (section === "m_orders") {
    return [ordersByStatus("ready"), "", ordersByStatus("in_progress"), "", unassigned()].join("\n");
  }
  if (section === "m_money") return [revenue(), "", debts()].join("\n");

  const date = fmtDate(new Date().toISOString().slice(0, 10));
  return [
    `Админ-меню · ${date}`,
    "",
    revenue().split("\n")[0],
    freeSlots(),
    "",
    bookingsOf("today"),
    "",
    ordersByStatus("ready"),
    "",
    ordersByStatus("in_progress"),
    "",
    unassigned(),
    "",
    stockSection(),
  ].join("\n");
}
