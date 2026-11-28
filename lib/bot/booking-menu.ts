/**
 * Запись на ремонт кнопками: работа → день → время.
 *
 * Клиенту не нужно печатать дату и время и не нужно выбирать мастера:
 * свободного находит сам бот. Всё состояние зашито в payload кнопки (`book:…`),
 * поэтому запись не сломается, если бот перезапустится между нажатиями.
 * Кнопки старых сообщений с прежней цепочкой (с мастером) тоже работают.
 */
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { notifyAdminMax } from "@/lib/notify";
import { addDays, fmtDate, isoDate, minutesOf } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import type { MaxButton } from "@/lib/max";
import { bookingActionRows } from "@/lib/bot/bookings";
import { notifyMasterBooking } from "@/lib/bot/booking-notify";

type Client = { id: number; name: string; phone: string };

/** Посты, как в lib/slots.ts (там POSTS = [1, 2]). */
const POSTS = [1, 2];

/** Сколько дней вперёд показываем в выборе дня. */
const DAYS_AHEAD = 4;

type Service = { id: number; name: string; price: number; duration: number };
type Master = { id: number; name: string };

function svcById(id: number): Service | undefined {
  return sqlite
    .prepare("SELECT id, name, price, duration FROM services WHERE id = ? AND active = 1")
    .get(id) as Service | undefined;
}

function topServices(limit = 6): Service[] {
  // Одинаковые названия (например, «Балансировка») схлопываем: клиенту нужен один пункт.
  return sqlite
    .prepare(
      `SELECT MIN(id) id, name, MIN(price) price, MIN(duration) duration
       FROM services WHERE active = 1
       GROUP BY name
       ORDER BY MIN(category), name
       LIMIT ?`
    )
    .all(limit) as Service[];
}

function parseHHMM(value: string | undefined, fallback: number) {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || "").trim());
  if (!m) return fallback;
  return Math.min(23 * 60 + 59, Number(m[1]) * 60 + Number(m[2]));
}

function overlaps(aStart: number, aDur: number, bStart: number, bDur: number) {
  return aStart < bStart + bDur && aStart + aDur > bStart;
}

function hhmm(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * Свободные окна дня: часы работы, свободный пост, занятость выбранного мастера,
 * без прошедшего времени.
 */
function freeDay(date: string, duration: number, masterId = 0): { time: string; post: number }[] {
  const s = readSettings(["work_start", "work_end", "slot_min"]);
  const step = Math.min(60, Math.max(5, Number(s.slot_min) || 30));
  const workStart = parseHHMM(s.work_start, 9 * 60);
  const workEnd = parseHHMM(s.work_end, 20 * 60);
  const now = new Date();
  const isToday = date === isoDate(now);
  const earliest = isToday ? Math.max(workStart, now.getHours() * 60 + now.getMinutes() + 15) : workStart;

  const busy = sqlite
    .prepare(
      `SELECT start_at, duration, post, master_id FROM bookings
       WHERE start_at >= ? AND start_at < ? AND status NOT IN ('canceled')`
    )
    .all(`${date}T00:00`, `${date}T23:59`) as { start_at: string; duration: number; post: number; master_id: number | null }[];

  const out: { time: string; post: number }[] = [];
  for (let m = workStart; m + duration <= workEnd; m += step) {
    if (m < earliest) continue;
    if (masterId && busy.some((b) => b.master_id === masterId && overlaps(m, duration, minutesOf(b.start_at), b.duration))) {
      continue;
    }
    const post = POSTS.find(
      (p) => !busy.some((b) => b.post === p && overlaps(m, duration, minutesOf(b.start_at), b.duration))
    );
    if (post) out.push({ time: hhmm(m), post });
  }
  return out;
}

function dayLabel(date: string, index: number) {
  if (index === 0) return "Сегодня";
  if (index === 1) return "Завтра";
  return new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "2-digit", month: "2-digit" }).format(
    new Date(`${date}T12:00`)
  );
}

function serviceRows(): MaxButton[][] {
  const rows: MaxButton[][] = [];
  for (const s of topServices()) {
    rows.push([{ type: "callback", text: s.name.slice(0, 60), payload: `book:svc:${s.id}` }]);
  }
  rows.push([{ type: "callback", text: "✍️ Другое — описать словами", payload: "cmd:другое" }]);
  return rows;
}

/** Дни вперёд с числом свободных окон — клиент сразу видит, где есть место. */
function dayRows(serviceId: number, duration: number, masterId = 0): MaxButton[][] {
  const now = new Date();
  const buttons: MaxButton[] = [];
  for (let d = 0; d < DAYS_AHEAD; d++) {
    const date = isoDate(addDays(now, d));
    const free = freeDay(date, duration, masterId).length;
    buttons.push({
      type: "callback",
      text: `${dayLabel(date, d)}${free ? ` · ${free}` : " · нет мест"}`,
      payload: `book:d:${serviceId}:${date}`,
    });
  }
  const rows: MaxButton[][] = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  rows.push([{ type: "callback", text: "⬅️ Другая работа", payload: "cmd:записаться" }]);
  return rows;
}

function timeRows(serviceId: number, date: string, duration: number, masterId = 0): MaxButton[][] {
  const slots = freeDay(date, duration, masterId).slice(0, 12);
  const buttons: MaxButton[] = slots.map((slot) => ({
    type: "callback",
    text: slot.time,
    payload: `book:t:${serviceId}:${date}T${slot.time}`,
  }));
  const rows: MaxButton[][] = [];
  for (let i = 0; i < buttons.length; i += 4) rows.push(buttons.slice(i, i + 4));
  rows.push([{ type: "callback", text: "⬅️ Другой день", payload: `book:svc:${serviceId}` }]);
  return rows;
}

function waitlistRow(serviceId: number): MaxButton[][] {
  return [
    [{ type: "callback", text: "⏳ Сообщить, когда освободится", payload: `wl:${serviceId}` }],
    [{ type: "callback", text: "⬅️ Другой день", payload: `book:svc:${serviceId}` }],
  ];
}

export type BookingReply = { text: string; rows: MaxButton[][] };

/** Сколько окон показываем в ответе на вопрос «когда можно записаться». */
const WINDOW_PREVIEW = 6;
/** Длительность для предпросмотра окон (обычный визит примерно на час). */
const PREVIEW_DURATION = 60;

/**
 * Ответ на общий вопрос о записи («когда можно записаться», «есть ли свободное
 * время»): показываем ближайшие свободные окна и кнопку «Записаться», а не
 * встречный вопрос про автомобиль и время.
 */
export function freeWindowsReply(client: Client | null): BookingReply {
  if (!client) {
    return {
      text:
        "Чтобы записаться, подтвердите номер телефона — так запись попадёт в вашу карточку и мастер увидит вашу машину.",
      rows: [[{ type: "request_contact", text: "📱 Подтвердить номер" }]],
    };
  }

  const now = new Date();
  const lines: string[] = [];
  let shown = 0;
  for (let d = 0; d < DAYS_AHEAD && shown < WINDOW_PREVIEW; d++) {
    const date = isoDate(addDays(now, d));
    const slots = freeDay(date, PREVIEW_DURATION);
    if (!slots.length) continue;
    const take = slots.slice(0, Math.min(3, WINDOW_PREVIEW - shown));
    shown += take.length;
    const more = slots.length > take.length ? ` и ещё ${slots.length - take.length}` : "";
    lines.push(`${dayLabel(date, d)}: ${take.map((slot) => slot.time).join(", ")}${more}`);
  }

  const text = shown
    ? `Свободные окна на ближайшие дни:\n${lines.join("\n")}\n\n` +
      "Нажмите «🛠 Записаться», выберите работу — покажу свободные дни и точные часы, запись сразу попадёт в вашу карточку."
    : "Свободных окон в ближайшие дни нет. Нажмите «🛠 Записаться» и выберите другой день или позвоните в сервис — подберём время вручную.";

  return {
    text,
    rows: [[{ type: "callback", text: "🛠 Записаться", payload: "cmd:записаться" }]],
  };
}

/** Точка входа: клиент нажал «Записаться» или кнопку из цепочки. */
export function bookingStart(client: Client | null): BookingReply {
  if (!client) {
    return {
      text:
        "Чтобы записаться, сначала подтвердите номер телефона кнопкой «📱 Подтвердить номер» — так запись попадёт в вашу карточку.",
      rows: [],
    };
  }
  return {
    text: "Запись на ремонт\n\nВыберите работу — покажу свободные дни:",
    rows: serviceRows(),
  };
}

/** Обработка кнопок записи. Возвращает null, если payload не наш. */
export function bookingButton(payload: string, client: Client | null): BookingReply | null {
  if (!payload.startsWith("book:")) return null;
  if (!client) return bookingStart(null);

  // payload: book:<шаг>:<числа и дата>. Режем по «:», а время внутри даты
  // оставляем в последнем сегменте — «10:00» не должно разваливаться.
  const parts = payload.split(":");
  const step = parts[1] || "";
  const svcId = Number(parts[2]);
  const svc = svcById(svcId);

  if (step === "svc") {
    if (!svc) return bookingStart(client);
    return {
      text: `${svc.name}\n${money(svc.price)} · около ${svc.duration} мин.\n\nВыберите день:`,
      rows: dayRows(svc.id, svc.duration),
    };
  }

  // Старая цепочка с выбором мастера: работа → мастер → день. Мастера учитываем,
  // чтобы кнопки в уже отправленных сообщениях не перестали работать.
  if (step === "m" || step === "days" || step === "day") {
    if (!svc) return bookingStart(client);
    const masterId = Number(parts[3]) || 0;
    if (step !== "day") {
      return { text: `${svc.name}\nВыберите день:`, rows: dayRows(svc.id, svc.duration, masterId) };
    }
    const date = parts[4] || "";
    const slots = freeDay(date, svc.duration, masterId).slice(0, 12);
    if (!slots.length) {
      return {
        text: `${svc.name}\n${dayLabel(date, 0)} — свободных окон нет.\n\nВыберите другой день или попросите сообщить, когда освободится время.`,
        rows: waitlistRow(svc.id),
      };
    }
    const grid: MaxButton[][] = [];
    const buttons: MaxButton[] = slots.map((slot) => ({
      type: "callback",
      text: slot.time,
      payload: `book:time:${svc.id}:${masterId}:${date}T${slot.time}`,
    }));
    for (let i = 0; i < buttons.length; i += 4) grid.push(buttons.slice(i, i + 4));
    grid.push([{ type: "callback", text: "⬅️ Другой день", payload: `book:svc:${svc.id}` }]);
    return { text: `${svc.name}\n${fmtDate(date)} — свободное время:`, rows: grid };
  }

  if (step === "d") {
    if (!svc) return bookingStart(client);
    const date = parts[3] || "";
    const slots = freeDay(date, svc.duration).slice(0, 12);
    if (!slots.length) {
      return {
        text: `${svc.name}\n${fmtDate(date)} — свободных окон нет.\n\nВыберите другой день или попросите сообщить, когда освободится время.`,
        rows: waitlistRow(svc.id),
      };
    }
    return {
      text: `${svc.name}\n${fmtDate(date)} — свободное время:`,
      rows: timeRows(svc.id, date, svc.duration),
    };
  }

  if (step === "t" || step === "time") {
    if (!svc) return bookingStart(client);
    // Восстанавливаем ISO-время: date:T:HH:MM разбилось при split(":").
    const masterId = step === "time" ? Number(parts[3]) || 0 : 0;
    const startAt = (step === "time" ? parts.slice(4) : parts.slice(3)).join(":");
    const res = createBooking(client, svc, masterId, startAt);
    if (!res.ok) {
      return {
        text: res.error || "Это время только что заняли. Выберите другое.",
        rows: dayRows(svc.id, svc.duration, masterId),
      };
    }
    return {
      text:
        `Готово! Вы записаны: ${fmtDate(startAt)}, ${startAt.slice(11, 16)} — ${svc.name}${res.masterName ? `, ${res.masterName}` : ""}.` +
        "\nМастер подтвердит запись звонком. Подтвердите приезд или отмените/перенесите кнопками ниже.",
      rows: bookingActionRows(res.bookingId),
    };
  }

  return bookingStart(client);
}

/** Создание записи: мастер по выбору клиента или первый свободный на посте. */
function createBooking(
  client: Client,
  svc: Service,
  masterId: number,
  startAt: string
):
  | { ok: true; post: number; masterName?: string; bookingId: number }
  | { ok: false; error: string } {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(startAt)) {
    return { ok: false, error: "Не разобрали время. Выберите окно заново." };
  }
  const start = minutesOf(startAt);
  const busy = sqlite
    .prepare(
      `SELECT post, master_id, start_at, duration FROM bookings
       WHERE date(start_at) = ? AND status <> 'canceled'`
    )
    .all(startAt.slice(0, 10)) as { post: number; master_id: number | null; start_at: string; duration: number }[];

  const post = POSTS.find(
    (p) =>
      !busy.some(
        (b) => b.post === p && overlaps(start, svc.duration, minutesOf(b.start_at), b.duration)
      )
  );
  if (!post) return { ok: false, error: "На это время уже нет свободного поста." };

  let master: Master | undefined;
  if (masterId) {
    master = sqlite.prepare("SELECT id, name FROM users WHERE id = ?").get(masterId) as Master | undefined;
    if (!master) return { ok: false, error: "Мастер не найден." };
    const clash = busy.some(
      (b) => b.master_id === master!.id && overlaps(start, svc.duration, minutesOf(b.start_at), b.duration)
    );
    if (clash) return { ok: false, error: `${master.name} в это время занят. Выберите другое окно.` };
  } else {
    master = sqlite
      .prepare("SELECT id, name FROM users WHERE active = 1 AND role = 'master' ORDER BY id LIMIT 1")
      .get() as Master | undefined;
  }
  if (!master) return { ok: false, error: "В сервисе не назначен ни один мастер." };

  const car = sqlite
    .prepare("SELECT id FROM vehicles WHERE client_id = ? ORDER BY id LIMIT 1")
    .get(client.id) as { id: number } | undefined;

  const created = sqlite
    .prepare(
      `INSERT INTO bookings (client_id, vehicle_id, master_id, service_id, start_at, duration, status, comment, source, post)
       VALUES (?,?,?,?,?,?,'new',?,'max',?)`
    )
    .run(client.id, car?.id ?? null, master.id, svc.id, startAt, svc.duration, "Запись из MAX-бота", post);

  void notifyAdminMax(
    `📅 Новая запись из MAX: ${fmtDate(startAt)}, ${startAt.slice(11, 16)} — ${svc.name}\n` +
      `Клиент: ${client.name} (${fmtPhone(client.phone)}) · мастер ${master.name} · пост ${post}`
  );
  // Мастеру — своё сообщение с кнопками, чтобы он не открывал CRM ради расписания.
  void notifyMasterBooking(Number(created.lastInsertRowid), "new");

  return { ok: true, post, masterName: master.name, bookingId: Number(created.lastInsertRowid) };
}
