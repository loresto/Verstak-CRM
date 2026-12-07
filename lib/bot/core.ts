import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { askAI, type ChatMessage } from "@/lib/ai";
import { maxSend, maxAnswerCallback, maxGetMessage, type MaxButton, type MaxUpdate } from "@/lib/max";
import { payButtons, sbpPayment } from "@/lib/pay";
import { saveRating } from "@/lib/reminders";
import { fmtDate, fmtTime, todayISO } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import { ensureClientToken } from "@/lib/cabinet";
import { bookingActionRows, bookingFlow, startMoveFromButton, upcomingActionRows } from "@/lib/bot/bookings";
import { sendReply } from "@/lib/bot/menu";
import { bookingButton, bookingStart, freeWindowsReply } from "@/lib/bot/booking-menu";
import { adminRows, adminSection, adminText, isAdminUser } from "@/lib/bot/admin";
import { panelRow, setPanelMode, type BotMode } from "@/lib/bot/panel";
import {
  cancelStaffBind,
  confirmStaffBind,
  masterGreeting,
  masterSalary,
  masterWorks,
  pendingStaff,
  requestStaffBind,
  staffByMaxId,
  type Staff,
} from "@/lib/bot/master";
import { markAllItemsDone, toggleItemDone } from "@/lib/work-flow";
import { logAction } from "@/lib/audit";
import { notifyAdminMax, notifyClient } from "@/lib/notify";
import { addWaitlist, bookFromWaitlist, dropWaitlist, offerFreedSlot } from "@/lib/waitlist";
import { phoneFromVerifiedMaxContact } from "@/lib/bot/contact";
import { notifyMasterBooking } from "@/lib/bot/booking-notify";
import { masterDay, masterNoShow, masterSetOrderStatus, masterTakeBooking } from "@/lib/bot/master-day";
import { alertLateCancel } from "@/lib/bot/alerts";
import { linkClientByToken } from "@/lib/bot/client-link";
import { askClientName, awaitingClientName, looksLikeName, saveClientName } from "@/lib/bot/register";

type Client = { id: number; name: string; phone: string };

/**
 * Режим диалога: клиент / админ / мастер.
 * Выбор «Меню клиента» сохраняется в bot_panel и перекрывает роль, иначе
 * администратор не сможет пользоваться ботом как клиент.
 */
function modeFor(userId: string, admin: boolean, staff?: Staff): BotMode {
  const saved = panelRow(userId)?.mode as BotMode | undefined;
  if (saved === "client") return "client";
  if (admin) return "admin";
  if (staff) return "master";
  return saved === "master" || saved === "admin" ? saved : "client";
}

function log(chatId: string, direction: "in" | "out", text: string) {
  try {
    sqlite
      .prepare("INSERT INTO bot_messages (chat_id, direction, text) VALUES (?,?,?)")
      .run(chatId, direction, text.slice(0, 4000));
  } catch {
    /* журнал не должен ломать ответ */
  }
}

function linkOf(userId: string): { client: Client } | null {
  const row = sqlite
    .prepare(
      `SELECT c.id, c.name, c.phone FROM bot_links l JOIN clients c ON c.phone = l.phone
       WHERE l.max_user_id = ?`
    )
    .get(userId) as Client | undefined;
  return row ? { client: row } : null;
}

function extractPhone(text: string): string | null {
  const m = text.match(/(?:\+7|8|7)?[\s(-]*(\d{3})[\s)-]*(\d{3})[\s-]*(\d{2})[\s-]*(\d{2})/);
  if (!m) return null;
  return `${m[1]}${m[2]}${m[3]}${m[4]}`;
}

function linkClient(client: Client, userId: string, name?: string) {
  sqlite
    .prepare(
      `INSERT INTO bot_links (phone, max_user_id, name) VALUES (?,?,?)
       ON CONFLICT(phone) DO UPDATE SET max_user_id = excluded.max_user_id,
         name = COALESCE(excluded.name, bot_links.name)`
    )
    .run(client.phone, userId, name || null);
}

function clientContext(client: Client | null) {
  if (!client) return "Клиент ещё не опознан: телефона в базе нет.";
  const cars = sqlite
    .prepare("SELECT plate, make, model, year, mileage FROM vehicles WHERE client_id = ?")
    .all(client.id) as { plate: string; make: string | null; model: string | null; year: number | null; mileage: number | null }[];
  const orders = sqlite
    .prepare(
      `SELECT o.number, o.status, o.created_at, o.closed_at,
              COALESCE((SELECT SUM(qty*price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount AS total,
              o.paid, v.plate
       FROM orders o LEFT JOIN vehicles v ON v.id=o.vehicle_id
       WHERE o.client_id = ? ORDER BY o.id DESC LIMIT 4`
    )
    .all(client.id) as { number: string; status: string; created_at: string; total: number; paid: number; plate: string | null }[];
  const bookings = sqlite
    .prepare(
      `SELECT b.start_at, b.duration, s.name AS service
       FROM bookings b LEFT JOIN services s ON s.id=b.service_id
       WHERE b.client_id = ? AND b.start_at >= datetime('now','localtime') AND b.status NOT IN ('canceled')
       ORDER BY b.start_at LIMIT 3`
    )
    .all(client.id) as { start_at: string; duration: number; service: string | null }[];

  const statusNames: Record<string, string> = {
    new: "новый", in_progress: "в работе", waiting: "ожидает запчасти",
    ready: "готов к выдаче", closed: "закрыт", canceled: "отменён",
  };

  return [
    `Клиент: ${client.name}, телефон ${fmtPhone(client.phone)}.`,
    cars.length
      ? "Автомобили: " + cars.map((c) => `${[c.make, c.model].filter(Boolean).join(" ")} ${c.plate}`.trim()).join("; ")
      : "Автомобилей в базе нет.",
    orders.length
      ? "Заказы: " + orders
          .map((o) => `№${o.number} (${statusNames[o.status] || o.status}) от ${fmtDate(o.created_at)}, сумма ${money(o.total)}, оплачено ${money(o.paid)}${o.plate ? `, ${o.plate}` : ""}`)
          .join("; ")
      : "Заказов ещё не было.",
    bookings.length
      ? "Ближайшие записи: " + bookings.map((b) => `${fmtDate(b.start_at)} ${fmtTime(b.start_at)} — ${b.service || "ремонт"}`).join("; ")
      : "Записей на будущее нет.",
  ].join("\n");
}

function servicesContext() {
  const rows = sqlite
    .prepare("SELECT name, price, duration FROM services WHERE active=1 ORDER BY category, name LIMIT 16")
    .all() as { name: string; price: number; duration: number }[];
  return rows.map((s) => `${s.name} — ${money(s.price)} (${s.duration} мин)`).join("; ");
}

/** Сумма к оплате по последнему наряду клиента (для кнопки «Оплатить N ₽»). */
function dueAmount(client: Client | null): number | null {
  if (!client) return null;
  const row = sqlite
    .prepare(
      `SELECT COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
       FROM orders o WHERE o.client_id = ? AND o.status <> 'canceled' ORDER BY o.id DESC LIMIT 1`
    )
    .get(client.id) as { due: number } | undefined;
  return row && row.due > 0.5 ? row.due : null;
}

function statusAnswer(client: Client | null) {
  if (!client) return null;
  const rows = sqlite
    .prepare(
      `SELECT o.number, o.status, o.created_at, o.closed_at, v.plate,
              COALESCE((SELECT SUM(qty*price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount AS total,
              o.paid
       FROM orders o LEFT JOIN vehicles v ON v.id=o.vehicle_id
       WHERE o.client_id = ? ORDER BY o.id DESC LIMIT 3`
    )
    .all(client.id) as { number: string; status: string; created_at: string; closed_at: string | null; plate: string | null; total: number; paid: number }[];
  if (rows.length === 0) return "В базе пока нет ваших заказ-нарядов. Если вы записаны на ремонт — напишите дату и время, проверим запись.";

  const names: Record<string, string> = {
    new: "создан, ждём автомобиль", in_progress: "в работе", waiting: "ожидаем запчасти",
    ready: "готов к выдаче", closed: "закрыт", canceled: "отменён",
  };
  return rows
    .map((o) => {
      const due = Math.max(0, o.total - o.paid);
      return `Наряд №${o.number}${o.plate ? ` (${o.plate})` : ""}: ${names[o.status] || o.status}. Сумма ${money(o.total)}${due > 0 ? `, к оплате ${money(due)}` : ", оплачен"}.`;
    })
    .join("\n");
}

function findService(name: string) {
  const clean = name.trim();
  return sqlite
    .prepare("SELECT id, name, price, duration FROM services WHERE active=1 AND name LIKE ? ORDER BY (name = ?) DESC LIMIT 1")
    .get(`%${clean}%`, clean) as { id: number; name: string; price: number; duration: number } | undefined;
}

function parseBookingMarker(reply: string): { text: string; booking: { date: string; time: string; service?: string; comment?: string } | null } {
  const m = reply.match(/\[\[BOOK:(\{[\s\S]*?\})\]\]/);
  if (!m) return { text: reply.trim(), booking: null };
  const text = reply.replace(m[0], "").trim();
  try {
    const raw = JSON.parse(m[1]) as { date?: string; time?: string; service?: string; comment?: string };
    if (!raw.date || !raw.time) return { text, booking: null };
    const date = raw.date.match(/^\d{4}-\d{2}-\d{2}$/) ? raw.date : null;
    const time = raw.time.match(/^\d{2}:\d{2}$/) ? raw.time : null;
    if (!date || !time) return { text, booking: null };
    return { text, booking: { date, time, service: raw.service, comment: raw.comment } };
  } catch {
    return { text, booking: null };
  }
}

function tryBook(client: Client, b: { date: string; time: string; service?: string; comment?: string }) {
  const startAt = `${b.date}T${b.time}`;
  const service = b.service ? findService(b.service) : undefined;
  const duration = service?.duration || 60;
  const master = sqlite
    .prepare("SELECT id FROM users WHERE active=1 AND role='master' ORDER BY id LIMIT 1")
    .get() as { id: number } | undefined;
  if (!master) return null;

  const clash = sqlite
    .prepare(
      `SELECT id FROM bookings WHERE master_id = ? AND status NOT IN ('canceled')
       AND datetime(replace(start_at,'T',' ')) < datetime(replace(?,'T',' '), '+' || ? || ' minutes')
       AND datetime(replace(start_at,'T',' '), '+' || duration || ' minutes') > datetime(replace(?,'T',' '))
       LIMIT 1`
    )
    .get(master.id, startAt, duration, startAt);
  if (clash) return null;

  const car = sqlite
    .prepare("SELECT id FROM vehicles WHERE client_id = ? ORDER BY id LIMIT 1")
    .get(client.id) as { id: number } | undefined;

  const created = sqlite
    .prepare(
      `INSERT INTO bookings (client_id, vehicle_id, master_id, service_id, start_at, duration, status, comment, source)
       VALUES (?,?,?,?,?,?,'new',?,'max')`
    )
    .run(
      client.id,
      car?.id ?? null,
      master.id,
      service?.id ?? null,
      startAt,
      duration,
      b.comment || "Заявка из MAX-бота"
    );

  void notifyMasterBooking(Number(created.lastInsertRowid), "new");
  return { id: Number(created.lastInsertRowid), startAt, duration, service: service?.name || "ремонт" };
}

export async function handleUpdate(update: MaxUpdate): Promise<void> {
  if (update.update_type === "bot_started") {
    await handleStarted(update);
    return;
  }
  if (update.update_type === "message_callback") {
    await handleCallback(update);
    return;
  }
  if (update.update_type !== "message_created") return;
  const msg = update.message;
  const attachments = msg?.body?.attachments;
  const mid = msg?.body?.mid;
  const hasContact = Array.isArray(attachments) && attachments.some(
    (attachment) => Boolean(attachment && typeof attachment === "object" && (attachment as { type?: unknown }).type === "contact")
  );
  const phone = phoneFromVerifiedMaxContact(
    attachments,
    process.env.MAX_BOT_TOKEN || readSettings(["bot_token"]).bot_token
  );
  let text = msg?.body?.text?.trim() || (hasContact ? "привязать номер" : "");
  // Long polling иногда не присылает тело сообщения — добираем его по id.
  if (!text && !hasContact && mid) {
    try {
      const fetched = await maxGetMessage(mid);
      const fetchedText = (fetched.data as { message?: { body?: { text?: string } } })?.message?.body?.text?.trim();
      if (fetchedText) text = fetchedText;
    } catch {
      /* не критично: обработаем как пустое */
    }
  }
  const chatId = msg?.recipient?.chat_id;
  const userId = msg?.sender?.user_id;
  if (!chatId || !userId || (!text && !hasContact)) return;
  await handleMessage({
    chatId: String(chatId),
    userId: String(userId),
    text: text || "привязать номер",
    senderName: msg?.sender?.name,
    phone,
    contactProvided: hasContact,
  });
}

/**
 * «Начать» в профиле бота (bot_started). MAX не присылает message_created,
 * поэтому без отдельной ветки человек видит пустой чат — так и выглядит «бот молчит».
 */
async function handleStarted(update: MaxUpdate): Promise<void> {
  const userId = update.user?.user_id;
  if (!userId) return;
  log(String(userId), "in", "[start]");

  // Мастер пришёл по ссылке с сайта: max.ru/<бот>?start=staff_КОД.
  const payload = (update.payload || "").trim();
  if (/^staff[_-]/i.test(payload)) {
    await linkStaff(String(userId), payload.replace(/^staff[_-]/i, ""), String(userId));
    return;
  }

  // Клиент пришёл по QR с карточки/наклейки: max.ru/<бот>?start=cl_<токен кабинета>.
  if (/^cl[_-]/i.test(payload)) {
    await linkClientByQr(String(userId), payload.replace(/^cl[_-]/i, ""), String(userId));
    return;
  }

  // Новый клиент сканировал QR на стойке: без карточки, регистрация по кнопке номера.
  if (/^reg$/i.test(payload)) {
    const s = readSettings(["org_name"]);
    const text =
      `Здравствуйте! Это «${s.org_name}».\n` +
      "Нажмите «Поделиться номером» — заведём карточку, покажем записи, документы и гарантию.\n" +
      "Или сразу выберите «Записаться».";
    await sendReply(
      String(userId),
      text,
      String(userId),
      [
        [{ type: "request_contact", text: "📱 Поделиться номером" }],
        [{ type: "callback", text: "🛠 Записаться", payload: "cmd:записаться" }],
      ],
      "client"
    );
    log(String(userId), "out", text);
    return;
  }

  const s = readSettings(["org_name", "org_phone", "bot_admin_max_id"]);
  const reply = `Здравствуйте! Я администратор «${s.org_name}». Подскажу цены и статус заказа, запишу на ремонт.${s.org_phone ? ` Телефон сервиса: ${s.org_phone}.` : ""}\n\nНапишите вопрос или выберите пункт меню ниже.`;
  const admin = isAdminUser(String(userId), s.bot_admin_max_id);
  const staff = staffByMaxId(String(userId));
  await sendReply(String(userId), reply, String(userId), undefined, modeFor(String(userId), admin, staff));
  log(String(userId), "out", reply);
}

/**
 * Привязка клиента по QR: токен из client_tokens однозначно указывает на клиента,
 * поэтому не нужно вводить телефон вручную. Чужой MAX и чужой номер не перетираем молча.
 */
async function linkClientByQr(userId: string, token: string, chatId: string) {
  const res = linkClientByToken(token, String(userId));
  if (!res.ok) {
    const text =
      res.error === "token"
        ? "Ссылка недействительна — попросите новую в сервисе."
        : "Этот телефон уже привязан к другому профилю MAX.\nНапишите администратору сервиса — он отвяжет старую привязку.";
    await sendReply(chatId, text, userId, undefined, "client");
    log(chatId, "out", text);
    return;
  }

  const s = readSettings(["org_name"]);
  const text =
    `Здравствуйте, ${res.name.split(" ")[0]}! Это «${s.org_name}».\n` +
    "Теперь здесь: статус ремонта, записи, документы и гарантия.\n" +
    "Выберите пункт меню ниже.";
  await sendReply(chatId, text, userId, undefined, "client");
  log(chatId, "out", text);
}

/**
 * Привязка сотрудника по коду с сайта — в два шага.
 * Сначала «Это вы, Имя?» и только по «Да» профиль привязывается:
 * иначе человек сканирует чужой QR и молча превращается в другого мастера.
 */
async function linkStaff(userId: string, code: string, chatId: string) {
  const res = requestStaffBind(code, userId);
  if (!res.ok || !res.staff) {
    const error = res.error || "Не удалось привязать профиль.";
    await sendReply(chatId, error, userId, undefined, "client");
    log(chatId, "out", error);
    return;
  }
  setPanelMode(userId, chatId, "client");
  const text =
    `Код принят. Это вы — ${res.staff.name}?\n` +
    `Подтвердите, чтобы бот показывал ваши работы и зарплату. Если это чужой профиль — нажмите «Нет».`;
  await sendReply(
    chatId,
    text,
    userId,
    [
      [
        { type: "callback", text: "✅ Да, это я", payload: "staffok" },
        { type: "callback", text: "❌ Нет", payload: "staffno" },
      ],
    ],
    "client"
  );
  log(chatId, "out", text);
}

/** Нажатие inline-кнопки: payload «cmd:…» превращается в сообщение с этим текстом. */
async function handleCallback(update: MaxUpdate): Promise<void> {
  const cb = update.callback;
  // Запускаем ACK немедленно, но не ждём сетевой round-trip перед ответом.
  // Иначе медленный /answers блокирует обработку кнопки на таймаут MAX API.
  if (cb?.callback_id) {
    void maxAnswerCallback(cb.callback_id).then(
      (result) => {
        if (!result.ok) console.error("MAX callback acknowledgement:", result.status || "", result.error || "request failed");
      },
      (error: unknown) => {
        console.error("MAX callback acknowledgement:", error instanceof Error ? error.message : error);
      }
    );
  }
  const payload = cb?.payload || "";
  const chatId = cb?.message?.recipient?.chat_id ?? cb?.user?.user_id;
  const userId = cb?.user?.user_id;
  if (!chatId || !userId) return;

  // Подтверждение привязки к профилю сотрудника.
  if (payload === "staffok" || payload === "staffno") {
    if (payload === "staffno") {
      const pending = pendingStaff(String(userId));
      cancelStaffBind(String(userId));
      const reply = pending
        ? `Хорошо, привязка к профилю «${pending.name}» отменена. Возьмите правильный код в CRM: Настройки → Команда.`
        : "Привязка отменена.";
      await sendReply(String(chatId), reply, String(userId), undefined, "client");
      log(String(chatId), "out", reply);
      return;
    }
    const res = confirmStaffBind(String(userId));
    if (!res.ok || !res.staff) {
      const error = res.error || "Не удалось привязать профиль.";
      await sendReply(String(chatId), error, String(userId), undefined, "client");
      log(String(chatId), "out", error);
      return;
    }
    setPanelMode(String(userId), String(chatId), "master");
    logAction(res.staff.id, "bot.staff_bind", "user", res.staff.id, { maxId: String(userId) });
    const text = masterGreeting(res.staff);
    await sendReply(String(chatId), text, String(userId), undefined, "master");
    log(String(chatId), "out", text);
    return;
  }

  // Клиент согласовал или отклонил работу в дефектной ведомости.
  if (payload.startsWith("appr:")) {
    const rest = payload.slice("appr:".length);
    const cut = rest.indexOf(":");
    const itemId = Number(cut < 0 ? rest : rest.slice(0, cut));
    const decision = (cut < 0 ? "" : rest.slice(cut + 1)) === "y" ? "approved" : "declined";
    const linked = linkOf(String(userId))?.client ?? null;
    const row = sqlite
      .prepare(
        `SELECT i.id, i.name, o.client_id, o.number FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.id = ?`
      )
      .get(itemId) as { id: number; name: string; client_id: number | null; number: string } | undefined;
    const reply =
      !row || !linked || row.client_id !== linked.id
        ? "Эта работа не относится к вашим нарядам — ничего не меняем."
        : decision === "approved"
          ? `Спасибо, согласовали: ${row.name} (наряд № ${row.number}).`
          : `Поняли, отказ: ${row.name} (наряд № ${row.number}). Мастер свяжется с вами.`;
    if (row && linked && row.client_id === linked.id) {
      sqlite.prepare("UPDATE order_items SET approval = ? WHERE id = ?").run(decision, itemId);
      logAction(null, "item.approval_client", "order_item", itemId, { decision });
      await notifyAdminMax(
        `${decision === "approved" ? "✅" : "⛔"} Клиент ${decision === "approved" ? "согласовал" : "отклонил"}: ${row.name}\nНаряд № ${row.number}`
      );
    }
    await sendReply(String(chatId), reply, String(userId), undefined, "client");
    log(String(chatId), "out", reply);
    return;
  }

  // Лист ожидания: клиент согласился на освободившееся время.
  if (payload.startsWith("wlbook:") || payload.startsWith("wlcancel:")) {
    const rest = payload.slice(payload.indexOf(":") + 1);
    const cut = rest.indexOf(":");
    const entryId = Number(cut < 0 ? rest : rest.slice(0, cut));
    if (payload.startsWith("wlcancel:")) {
      dropWaitlist(entryId);
      const reply = "Хорошо, убрали из листа ожидания. Появится окно — сообщим.";
      await sendReply(String(chatId), reply, String(userId), undefined, "client");
      log(String(chatId), "out", reply);
      return;
    }
    const startAt = rest.slice(cut + 1);
    const res = bookFromWaitlist(entryId, startAt);
    const reply = res.ok
      ? `Готово! Вы записаны: ${fmtDate(startAt)}, ${fmtTime(startAt)}. Мастер подтвердит звонком.` +
        " Подтвердить, перенести или отменить можно кнопками ниже."
      : res.error || "Не получилось записать на это время.";
    if (res.ok) {
      await notifyAdminMax(`📅 Запись из листа ожидания: ${fmtDate(startAt)}, ${fmtTime(startAt)}`);
    }
    await sendReply(
      String(chatId),
      reply,
      String(userId),
      res.ok && res.bookingId ? bookingActionRows(res.bookingId) : undefined,
      "client"
    );
    log(String(chatId), "out", reply);
    return;
  }

  // Клиент подтвердил или отменил запись из напоминания.
  if (payload.startsWith("conf:")) {
    const rest = payload.slice("conf:".length);
    const cut = rest.indexOf(":");
    const bookingId = Number(cut < 0 ? rest : rest.slice(0, cut));
    const answer = cut < 0 ? "" : rest.slice(cut + 1);
    const booking = sqlite
      .prepare(
        `SELECT b.id, b.start_at, b.status, c.name client FROM bookings b LEFT JOIN clients c ON c.id = b.client_id WHERE b.id = ?`
      )
      .get(bookingId) as { id: number; start_at: string; status: string; client: string | null } | undefined;
    if (!booking || booking.status === "canceled") {
      const reply = "Эта запись уже неактуальна. Напишите «мои записи», чтобы посмотреть актуальные.";
      await sendReply(String(chatId), reply, String(userId), undefined, "client");
      log(String(chatId), "out", reply);
      return;
    }
    if (answer === "y") {
      sqlite.prepare("UPDATE bookings SET confirmed = 1, status = 'confirmed' WHERE id = ?").run(bookingId);
      const reply =
        `Спасибо, ждём вас ${fmtDate(booking.start_at)} в ${fmtTime(booking.start_at)}.` +
        " Если планы изменятся — перенесите или отмените кнопкой ниже.";
      await sendReply(String(chatId), reply, String(userId), bookingActionRows(bookingId), "client");
      log(String(chatId), "out", reply);
      return;
    }
    // «Перенести» из напоминания или списка записей: сразу показываем окна.
    if (answer === "m") {
      const reply = startMoveFromButton(String(userId), bookingId);
      await sendReply(String(chatId), reply, String(userId), undefined, "client");
      log(String(chatId), "out", reply);
      return;
    }
    sqlite
      .prepare("UPDATE bookings SET status = 'canceled', confirmed = 0 WHERE id = ?")
      .run(bookingId);
    logAction(null, "booking.cancel_client", "booking", bookingId, { via: "max-confirm" });
    await notifyAdminMax(
      `⛔ Клиент ${booking.client || ""} отменил запись через MAX: ${fmtDate(booking.start_at)}, ${fmtTime(booking.start_at)}`
    );
    void notifyMasterBooking(bookingId, "canceled");
    void alertLateCancel(bookingId, "кнопка в напоминании");
    await offerFreedSlot(booking.start_at);
    const reply = "Запись отменена. Если нужно другое время — напишите «записаться».";
    await sendReply(String(chatId), reply, String(userId), undefined, "client");
    log(String(chatId), "out", reply);
    return;
  }

  // Отметка выполненной работы мастером: обновляет наряд и его прогресс.
  if (payload.startsWith("work:item:")) {
    const staff = staffByMaxId(String(userId));
    if (!staff) return;
    const itemId = Number(payload.slice("work:item:".length));
    const res = await toggleItemDone(itemId, { id: staff.id, name: staff.name, role: staff.role });
    const note = res.ok
      ? `${res.nextDone ? "✓ Отмечено" : "↩️ Отметка снята"} · готово ${res.progress}% наряда`
      : res.error || "Не получилось";
    logAction(staff.id, res.ok ? "work.toggle_bot" : "work.toggle_bot_denied", "order_item", itemId, {
      nextDone: res.nextDone,
      error: res.error,
    });
    const panel = masterWorks(staff.id, note);
    await sendReply(String(chatId), panel.text, String(userId), panel.rows, "master");
    log(String(chatId), "out", panel.text);
    return;
  }

  // Кнопки из мгновенных алертов: отдать освободившееся окно или напомнить о долге.
  if (payload.startsWith("alert:")) {
    if (!isAdminUser(String(userId), readSettings(["bot_admin_max_id"]).bot_admin_max_id)) return;
    if (payload.startsWith("alert:wl:")) {
      const startAt = payload.slice("alert:wl:".length);
      const offered = await offerFreedSlot(startAt);
      const reply = offered
        ? `Отправили предложение на ${fmtDate(startAt)}, ${fmtTime(startAt)} первому в листе ожидания. Если откажется — предложим следующему.`
        : "Предложить некому: в листе ожидания никого с MAX или окно уже занято.";
      await sendReply(String(chatId), reply, String(userId), undefined, "admin");
      log(String(chatId), "out", reply);
      return;
    }
    if (payload.startsWith("alert:debt:")) {
      const orderId = Number(payload.slice("alert:debt:".length));
      const o = sqlite
        .prepare(
          `SELECT o.number, o.client_id, c.name client,
                  COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
           FROM orders o LEFT JOIN clients c ON c.id = o.client_id WHERE o.id = ?`
        )
        .get(orderId) as { number: string; client_id: number | null; client: string | null; due: number } | undefined;
      if (!o) return;
      const sent = await notifyClient(
        o.client_id,
        `Здравствуйте! Напоминаем: по наряду № ${o.number} осталось оплатить ${money(Math.max(0, Number(o.due)))}.\n` +
          "Оплатить можно по кнопке ниже — перевод через СБП. Если оплата уже прошла — просто проигнорируйте сообщение.",
        {
          kind: "debt-reminder",
          dedupeKey: `debt-reminder:${orderId}:${todayISO()}`,
          buttons: payButtons(Math.max(0, Number(o.due))),
        }
      );
      const reply = sent
        ? `Напоминание об оплате наряда № ${o.number} отправлено клиенту в MAX.`
        : "Клиент не привязан к MAX — позвоните ему, сообщение не ушло.";
      await sendReply(String(chatId), reply, String(userId), undefined, "admin");
      log(String(chatId), "out", reply);
      return;
    }
    return;
  }

  // Мастер отмечает приём машины, неявку и статус наряда — без сайта.
  if (
    payload.startsWith("mst:take:") ||
    payload.startsWith("mst:miss:") ||
    payload.startsWith("mst:start:") ||
    payload.startsWith("mst:ready:")
  ) {
    const staff = staffByMaxId(String(userId));
    if (!staff) return;
    const [kind, rawId] = payload.slice(4).split(":");
    const id = Number(rawId);
    const res =
      kind === "take"
        ? masterTakeBooking(id, staff)
        : kind === "miss"
          ? masterNoShow(id, staff)
          : masterSetOrderStatus(id, staff, kind === "start" ? "in_progress" : "ready");
    const panel = masterDay(staff.id, res.note || (res.ok ? undefined : res.error));
    setPanelMode(String(userId), String(chatId), "master");
    await sendReply(String(chatId), panel.text, String(userId), panel.rows, "master");
    log(String(chatId), "out", panel.text);
    return;
  }

  // Мастер получил уведомление о записи и ответил кнопкой («✅ В курсе» / «⚠️ Не смогу»).
  if (payload.startsWith("mst:ok:") || payload.startsWith("mst:no:")) {
    const staff = staffByMaxId(String(userId));
    if (!staff) return;
    const agreed = payload.startsWith("mst:ok:");
    const bookingId = Number(payload.replace(/^mst:(ok|no):/, ""));
    const b = sqlite
      .prepare(
        `SELECT b.id, b.start_at, b.status, b.master_id, c.name AS client
         FROM bookings b LEFT JOIN clients c ON c.id = b.client_id
         WHERE b.id = ?`
      )
      .get(bookingId) as
      | { id: number; start_at: string; status: string; master_id: number | null; client: string | null }
      | undefined;
    if (!b || b.master_id !== staff.id || b.status === "canceled") {
      const reply = "Эта запись уже не ваша или отменена. Нажмите «📅 Мой приём» — покажу актуальные.";
      await sendReply(String(chatId), reply, String(userId), undefined, "master");
      log(String(chatId), "out", reply);
      return;
    }
    const when = `${fmtDate(b.start_at)}, ${fmtTime(b.start_at)}`;
    if (agreed) {
      const reply = `Принято, вы будете на записи ${when}${b.client ? ` (${b.client})` : ""}. Клиента напомним заранее.`;
      await sendReply(
        String(chatId),
        reply,
        String(userId),
        [
          [{ type: "callback", text: "📅 Мой приём", payload: "cmd:мои записи" }],
          [{ type: "callback", text: "🧰 Мои работы", payload: "cmd:мои работы" }],
        ],
        "master"
      );
      log(String(chatId), "out", reply);
      return;
    }
    logAction(staff.id, "booking.master_declined", "booking", bookingId, { start_at: b.start_at });
    await notifyAdminMax(
      `⚠️ Мастер ${staff.name} не сможет провести запись: ${when}${b.client ? `, ${b.client}` : ""}.\n` +
        "Нужно переназначить мастера или связаться с клиентом."
    );
    const reply = "Передали администратору — он переназначит мастера или свяжется с клиентом.";
    await sendReply(String(chatId), reply, String(userId), undefined, "master");
    log(String(chatId), "out", reply);
    return;
  }

  // Мастер закрыл весь наряд одной кнопкой — сайт и логин не нужны.
  if (payload.startsWith("work:all:")) {
    const staff = staffByMaxId(String(userId));
    if (!staff) return;
    const orderId = Number(payload.slice("work:all:".length));
    const res = await markAllItemsDone(orderId, { id: staff.id, name: staff.name, role: staff.role });
    logAction(staff.id, res.ok ? "work.all_bot" : "work.all_bot_denied", "order", orderId, {
      error: res.error,
    });
    const note = res.ok
      ? "✅ Наряд отмечен выполненным, администратору ушло уведомление."
      : res.error || "Не получилось отметить наряд.";
    const panel = masterWorks(staff.id, note);
    await sendReply(String(chatId), panel.text, String(userId), panel.rows, "master");
    log(String(chatId), "out", panel.text);
    return;
  }

  // Лист ожидания: свободных окон нет — клиент просит сообщить, когда появится.
  if (payload.startsWith("wl:")) {
    const serviceId = Number(payload.slice(3));
    const client = linkOf(String(userId))?.client ?? null;
    if (!client) {
      const reply = "Чтобы встать в лист ожидания, подтвердите номер телефона кнопкой «📱 Поделиться номером».";
      await sendReply(String(chatId), reply, String(userId), undefined, "client");
      log(String(chatId), "out", reply);
      return;
    }
    addWaitlist({ clientId: client.id, name: client.name, phone: client.phone, serviceId });
    await notifyAdminMax(`⏳ Лист ожидания: ${client.name} (${fmtPhone(client.phone)})`);
    const reply =
      "Поставили в лист ожидания. Как только освободится подходящее время — пришлём его сюда, записаться можно будет одной кнопкой.";
    await sendReply(String(chatId), reply, String(userId), undefined, "client");
    log(String(chatId), "out", reply);
    return;
  }

  // Запись кнопками: работа → мастер → день → время. Состояние живёт в payload кнопки.
  if (payload.startsWith("book:")) {
    const res = bookingButton(payload, linkOf(String(userId))?.client ?? null);
    if (res) {
      const admin = isAdminUser(String(userId), readSettings(["bot_admin_max_id"]).bot_admin_max_id);
      const staff = staffByMaxId(String(userId));
      await sendReply(String(chatId), res.text, String(userId), res.rows, modeFor(String(userId), admin, staff));
      log(String(chatId), "out", res.text);
    }
    return;
  }

  if (!payload.startsWith("cmd:")) return;
  const text = payload.slice(4).trim();
  if (!text) return;
  await handleMessage({
    chatId: String(chatId),
    userId: String(userId),
    text,
    senderName: cb?.user?.name,
  });
}

async function handleMessage(m: {
  chatId: string;
  userId: string;
  text: string;
  senderName?: string;
  phone?: string | null;
  contactProvided?: boolean;
}): Promise<void> {
  const { chatId, userId, text, senderName } = m;

  const s = readSettings();
  const admin = isAdminUser(userId, s.bot_admin_max_id);
  const staff = staffByMaxId(userId);
  const mode: BotMode = modeFor(userId, admin, staff);
  log(String(chatId), "in", text);

  // Привязка мастера кодом с сайта: «staff-XXXXXX» сообщением (если deep link не сработал).
  const codeMatch = /^staff[_-]?([A-Za-z0-9]{6})$/i.exec(text.trim());
  if (codeMatch && !staff) {
    await linkStaff(userId, codeMatch[1], chatId);
    return;
  }

  // «Меню»/«Старт» — всегда открывает меню текущей роли, а не ответ ИИ.
  if (/^\/?(start|menu|меню|главное меню)$/i.test(text.trim())) {
    if (mode === "admin") {
      const reply = adminText("panel");
      setPanelMode(userId, chatId, "admin");
      await sendReply(chatId, reply, userId, adminRows("panel"), "admin");
      log(String(chatId), "out", reply);
      return;
    }
    if (mode === "master" && staff) {
      setPanelMode(userId, chatId, "master");
      const panel = masterDay(staff.id);
      await sendReply(chatId, panel.text, userId, panel.rows, "master");
      log(String(chatId), "out", panel.text);
      return;
    }
    const reply = `«${s.org_name}» — на связи.\nВыберите действие или напишите вопрос.`;
    await sendReply(chatId, reply, userId, undefined, "client");
    log(String(chatId), "out", reply);
    return;
  }

  // Возврат из админки/мастерского меню в клиентские кнопки.
  if ((admin || staff) && /^(клиент|меню клиента|клиентское меню)$/i.test(text.trim())) {
    setPanelMode(userId, chatId, "client");
    const reply = `Клиентское меню «${s.org_name}». Выберите действие.`;
    await sendReply(chatId, reply, userId, undefined, "client");
    log(String(chatId), "out", reply);
    return;
  }

  // Админ-меню: сводка по сервису — только для MAX-аккаунта из настроек.
  if (admin) {
    const section = adminSection(text);
    if (section) {
      setPanelMode(userId, chatId, "admin");
      const reply = adminText(section);
      await sendReply(chatId, reply, userId, adminRows(section), "admin");
      log(String(chatId), "out", reply);
      return;
    }
  }

  // Мастер: работы, зарплата, свой приём — кнопками, без доступа к админке.
  if (staff) {
    const key = text.trim().toLowerCase();
    if (key === "мои работы" || key === "работы") {
      setPanelMode(userId, chatId, "master");
      const panel = masterWorks(staff.id);
      await sendReply(chatId, panel.text, userId, panel.rows, "master");
      log(String(chatId), "out", panel.text);
      return;
    }
    if (key === "моя зарплата" || key === "зарплата") {
      setPanelMode(userId, chatId, "master");
      const reply = masterSalary(staff.id);
      await sendReply(chatId, reply, userId, undefined, "master");
      log(String(chatId), "out", reply);
      return;
    }
    if (
      key === "мой день" ||
      key === "мой приём" ||
      key === "мой прием" ||
      (key === "мои записи" && mode === "master")
    ) {
      setPanelMode(userId, chatId, "master");
      const panel = masterDay(staff.id);
      await sendReply(chatId, panel.text, userId, panel.rows, "master");
      log(String(chatId), "out", panel.text);
      return;
    }
  }

  // Поиск по госномеру: клиент вводит номер — показываем его историю работ.
  const plate = text.trim().toUpperCase().replace(/\s+/g, "");
  if (/^[АВЕКМНОРСТУХ]\d{3}[АВЕКМНОРСТУХ]{2}\d{2,3}$/.test(plate)) {
    const car = sqlite
      .prepare(
        `SELECT v.id, v.plate, v.make, v.model, v.year, v.mileage, v.client_id, c.name client
         FROM vehicles v LEFT JOIN clients c ON c.id = v.client_id
         WHERE UPPER(REPLACE(v.plate,' ','')) = ?`
      )
      .get(plate) as
      | { id: number; plate: string; make: string | null; model: string | null; year: number | null; mileage: number | null; client_id: number | null; client: string | null }
      | undefined;
    const linked = linkOf(userId)?.client;

    if (!car) {
      const reply = `Машину с номером ${plate} в базе не нашли. Если вы у нас были — напишите «привязать номер», чтобы мы нашли карточку по телефону.`;
      await sendReply(chatId, reply, userId, undefined, mode);
      log(String(chatId), "out", reply);
      return;
    }
    if (!linked || car.client_id !== linked.id) {
      const reply = `Номер ${plate} есть в базе, но он привязан к другому клиенту. Чтобы видеть историю, подтвердите свой номер кнопкой «📱 Поделиться номером».`;
      await sendReply(chatId, reply, userId, undefined, mode);
      log(String(chatId), "out", reply);
      return;
    }

    const history = sqlite
      .prepare(
        `SELECT o.number, o.status, o.created_at, o.closed_at, o.mileage,
                COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount AS total
         FROM orders o WHERE o.vehicle_id = ? ORDER BY o.id DESC LIMIT 5`
      )
      .all(car.id) as { number: string; status: string; created_at: string; closed_at: string | null; mileage: number | null; total: number }[];

    const carName = [car.make, car.model, car.year].filter(Boolean).join(" ") || "автомобиль";
    const reply = [
      `${carName} · ${car.plate}${car.mileage ? ` · пробег ${car.mileage.toLocaleString("ru-RU")} км` : ""}`,
      history.length
        ? "Последние работы:\n" +
          history
            .map(
              (h) =>
                `• ${fmtDate(h.created_at)} — № ${h.number}${h.closed_at ? " (закрыт)" : ""} · ${money(h.total)}${h.mileage ? ` · ${h.mileage.toLocaleString("ru-RU")} км` : ""}`
            )
            .join("\n")
        : "Работ по этой машине ещё не было.",
      "Записать на ремонт — кнопка «🛠 Записаться».",
    ].join("\n\n");
    await sendReply(chatId, reply, userId, undefined, mode);
    log(String(chatId), "out", reply);
    return;
  }

  if (m.contactProvided && !m.phone) {
    const reply = "Не удалось подтвердить номер из карточки контакта. Нажмите «📱 Поделиться номером» в меню бота и подтвердите отправку ещё раз.";
    await sendReply(chatId, reply, userId, undefined, mode);
    log(String(chatId), "out", reply);
    return;
  }

  if (/^(привязать номер|привязать телефон)$/i.test(text.trim()) && !m.phone) {
    const reply = "Чтобы безопасно найти или создать вашу карточку, нажмите «📱 Поделиться номером» и подтвердите отправку номера MAX.";
    await sendReply(chatId, reply, userId, undefined, mode);
    log(String(chatId), "out", reply);
    return;
  }

  // Новый клиент вводит имя — записываем в карточку, созданную по номеру.
  if (
    !m.contactProvided &&
    !text.startsWith("cmd:") &&
    awaitingClientName(String(userId)) &&
    looksLikeName(text)
  ) {
    const saved = saveClientName(String(userId), text);
    if (saved.ok && saved.name) {
      const reply =
        `Приятно познакомиться, ${saved.name.split(" ")[0]}!\n` +
        "Карточка готова. Теперь можно записаться на ремонт, смотреть статус и документы.";
      await sendReply(chatId, reply, userId, undefined, "client");
      log(String(chatId), "out", reply);
      return;
    }
  }

  // 0. Оценка после ремонта: клиент просто отвечает цифрой 1–5.
  const score = /^\s*([1-5])\s*[.!]?\s*$/.exec(text);
  const rated = score ? saveRating(String(userId), Number(score[1])) : null;
  if (rated) {
    // Хорошая оценка — просим отзыв на карте; плохая — сразу руководителю в MAX.
    // Если ссылка на отзывы не задана, берём карточку организации в Яндекс Картах.
    const reviewUrl = (s.review_url || s.org_maps_url || "").trim();
    const low = rated.score <= 3;
    if (low) {
      await notifyAdminMax(
        `⚠️ Клиент поставил ${rated.score} из 5` +
          `${rated.clientName ? ` — ${rated.clientName}` : ""}` +
          `${rated.orderNumber ? `, наряд № ${rated.orderNumber}` : ""}` +
          `${rated.phone ? `, тел. ${fmtPhone(rated.phone)}` : ""}.\n` +
          "Позвоните: недовольство лучше разобрать сразу, пока клиент не ушёл к другим.",
        rated.orderId ? `rating-low:${rated.orderId}` : undefined
      );
    }
    const reply = low
      ? `Спасибо за честную оценку — передали руководителю, разберёмся и перезвоним.`
      : `Спасибо за оценку! ${reviewUrl ? "Будем благодарны за отзыв — это помогает другим водителям нас найти." : `Передали её мастерам и руководителю «${s.org_name}».`}`;
    await sendReply(
      chatId,
      reply,
      userId,
      !low && reviewUrl
        ? [[{ type: "link", text: "⭐ Оставить отзыв", url: reviewUrl }]]
        : undefined,
      mode
    );
    log(String(chatId), "out", reply);
    return;
  }

  // 1. Привязка выполняется только по номеру из проверенной кнопкой MAX карточки.
  let client = linkOf(String(userId))?.client ?? null;
  if (m.contactProvided && m.phone) {
    const phone = m.phone;
    const found = sqlite
      .prepare("SELECT id, name, phone FROM clients WHERE phone = ?")
      .get(phone) as Client | undefined;
    const isNew = !found;
    const linkedClient = found || (() => {
      const name = senderName || `Клиент MAX ${fmtPhone(phone)}`;
      const result = sqlite
        .prepare("INSERT INTO clients (name, phone, note) VALUES (?,?,?)")
        .run(name, phone, "Зарегистрирован через подтверждённый контакт MAX-бота");
      return { id: Number(result.lastInsertRowid), name, phone };
    })();

    const existingLink = sqlite
      .prepare("SELECT max_user_id FROM bot_links WHERE phone = ?")
      .get(linkedClient.phone) as { max_user_id: string } | undefined;
    const currentLink = sqlite
      .prepare("SELECT phone FROM bot_links WHERE max_user_id = ?")
      .get(String(userId)) as { phone: string } | undefined;

    if (existingLink && existingLink.max_user_id !== String(userId)) {
      const reply = "Этот номер уже привязан к другому MAX-аккаунту. Свяжитесь с администратором сервиса, чтобы проверить привязку.";
      await sendReply(chatId, reply, userId, undefined, mode);
      log(String(chatId), "out", reply);
      return;
    }
    if (currentLink && currentLink.phone !== linkedClient.phone) {
      const reply = "Ваш MAX-аккаунт уже привязан к другой карточке клиента. Свяжитесь с администратором, чтобы проверить привязку.";
      await sendReply(chatId, reply, userId, undefined, mode);
      log(String(chatId), "out", reply);
      return;
    }

    linkClient(linkedClient, String(userId), senderName);
    client = linkedClient;
    const cabinet = s.public_url
      ? `\nЛичный кабинет: ${s.public_url.replace(/\/$/, "")}/my/${ensureClientToken(linkedClient.id)}`
      : "\nСсылка на личный кабинет появится после настройки публичного адреса CRM.";
    const reply = isNew
      ? `Номер подтверждён — карточка создана.${cabinet}\n\nКак вас зовут? Напишите имя и фамилию, чтобы мастер знал, к кому обращаться.`
      : `Готово, ${linkedClient.name.split(" ")[0]}! Ваш номер подтверждён, MAX привязан к карточке клиента.${cabinet}\nТеперь доступны записи, история заказов и документы.`;
    if (isNew) {
      askClientName(String(userId));
      void notifyAdminMax(`Новый клиент в MAX: ${fmtPhone(phone)}\nИмя уточняется в боте.`);
    }
    await sendReply(chatId, reply, userId, undefined, mode);
    log(String(chatId), "out", reply);
    return;
  }

  if (extractPhone(text)) {
    const reply = "Для безопасной регистрации не отправляйте номер текстом — используйте кнопку «📱 Поделиться номером» в меню бота.";
    await sendReply(chatId, reply, userId, undefined, mode);
    log(String(chatId), "out", reply);
    return;
  }

  // Запись кнопками: клиент выбирает работу, день и время — без печати дат.
  if (/^записаться$/i.test(text.trim())) {
    const res = bookingStart(client);
    await sendReply(chatId, res.text, userId, res.rows, mode);
    log(String(chatId), "out", res.text);
    return;
  }

  // Оплата по СБП: «оплата», «как оплатить», «сбп» — номер и кнопка оплаты.
  if (/^(оплат[а-яё]*|сбп|qr|как\s+оплатить|реквизиты\s+(для\s+)?оплаты)$/i.test(text.trim())) {
    const pay = sbpPayment();
    const reply = pay.phone
      ? pay.payable
        ? `Оплата по СБП: ${pay.bank}. Нажмите «Оплатить» — откроется платёжная страница банка.`
        : `Оплата по СБП: ${pay.bank}, ${pay.pretty}. Переведите по номеру — наряд укажите в назначении платежа.`
      : `Оплата в «${s.org_name}»${s.org_phone ? ` — по телефону ${s.org_phone}` : ""}.`;
    const rows = payButtons(dueAmount(client));
    await sendReply(chatId, reply, userId, rows.length ? rows : undefined, mode);
    log(String(chatId), "out", reply);
    return;
  }

  // 2. Кабинет клиента в MAX: свои записи — посмотреть, отменить, перенести.
  const cabinetReply = await bookingFlow({
    client,
    userId: String(userId),
    text,
  });
  if (cabinetReply) {
    // К списку записей — кнопки «✅ приеду / 🔁 перенести / ❌ отменить».
    const rows = client && /^Ваши записи:/.test(cabinetReply) ? upcomingActionRows(client) : undefined;
    await sendReply(chatId, cabinetReply, userId, rows, mode);
    log(String(chatId), "out", cabinetReply);
    return;
  }

  // 3. Вопрос о статусе — отвечаем фактами из базы
  const lower = text.toLowerCase();
  const asksStatus = /(статус|готов|когда будет|где машина|заказ|наряд|оплат)/.test(lower);
  if (asksStatus && client) {
    const facts = statusAnswer(client);
    if (facts) {
      const reply = `Здравствуйте, ${client.name.split(" ")[0]}!\n${facts}\n\nЕсли нужны подробности — напишите мастеру или позвоните: ${s.org_phone || "в сервис"}.`;
      await sendReply(chatId, reply, userId, undefined, mode);
      log(String(chatId), "out", reply);
      return;
    }
  }

  // 4. Общий вопрос о записи («когда можно записаться», «есть ли свободное
  // время») — показываем свободные окна и кнопку записи. Если клиент уже назвал
  // конкретное время, отдаём вопрос ИИ — он попробует записать сразу.
  const asksWhenFree =
    /(когда|во\s+сколько)\s+(можно|могу|получится|есть|у\s+вас|лучше|свободн)/i.test(lower) ||
    /(свободн|окошк|слот)\w*\s*(ли\s+)?(врем|окн|мест|час)/i.test(lower) ||
    /(есть|какие)\s+(ли\s+)?(свободн|окн|мест|врем|слот|окошк)\w*/i.test(lower) ||
    /(хочу|можно|хотел\w*|могу)\s+(записаться|записать)/i.test(lower);
  const hasExactTime =
    /\d{1,2}\s*[:.]\s*\d{2}/.test(text) || /\bв\s+\d{1,2}(?![\d:])/.test(text);
  if (asksWhenFree && !hasExactTime) {
    const res = freeWindowsReply(client);
    await sendReply(chatId, res.text, userId, res.rows, mode);
    log(String(chatId), "out", res.text);
    return;
  }

  // 5. Свободный вопрос — отвечает ИИ
  const history = sqlite
    .prepare("SELECT direction, text FROM bot_messages WHERE chat_id = ? ORDER BY id DESC LIMIT 8")
    .all(String(chatId)) as { direction: string; text: string }[];
  const now = new Date();
  const todayStr = `${String(now.getDate()).padStart(2, "0")}.${String(now.getMonth() + 1).padStart(2, "0")}.${now.getFullYear()}`;

  const system = `${s.bot_persona}

Ты — администратор автосервиса «${s.org_name}». Телефон: ${s.org_phone || "не указан"}. Адрес: ${s.org_address || "не указан"}. Часы: ${s.work_start}–${s.work_end}.
Сегодня ${todayStr}. Не придумывай цены и статусы, используй только данные ниже.
Прайс (часть): ${servicesContext()}

${clientContext(client)}

Правила:
- Отвечай кратко, 1–4 предложения, без списков и markdown.
- Про записи клиент управляет сам через команды: «мои записи», «отмена 1», «перенос 1» — если спрашивает об отмене или переносе, напомни эти команды, сам ничего не меняй.
- Если клиент хочет записаться и уже назвал дату и время — добавь в конце ответа строку строго вида [[BOOK:{"date":"YYYY-MM-DD","time":"HH:MM","service":"название"}]]
- На общий вопрос о записи («когда можно записаться», «есть ли свободное время») не задавай встречных вопросов про автомобиль или удобное время: свободные окна уже показаны клиенту отдельным сообщением, предложи нажать «🛠 Записаться».
- Встречный вопрос задавай, только если без него нельзя выполнить просьбу (например, клиент назвал время, но не сказал, что чинить); телефон спрашивай только когда без него не обойтись, без [[BOOK]].
- Не обещай то, чего нет в данных.`;

  const messages: ChatMessage[] = [{ role: "system", content: system }];
  for (const h of history.reverse()) {
    messages.push({ role: h.direction === "in" ? "user" : "assistant", content: h.text.slice(0, 1000) });
  }
  messages.push({ role: "user", content: text });

  let reply = await askAI(messages, { temperature: 0.35, maxTokens: 320 });
  let booked = false;
  let replyRows: MaxButton[][] | undefined;

  if (reply) {
    const parsed = parseBookingMarker(reply);
    reply = parsed.text || reply;
    if (parsed.booking && client) {
      const res = tryBook(client, parsed.booking);
      if (res) {
        reply += `\n\nЗаписал вас: ${fmtDate(res.startAt)}, ${fmtTime(res.startAt)} — ${res.service}. Мастер подтвердит запись звонком.`;
        booked = true;
        replyRows = bookingActionRows(res.id);
      } else {
        reply += `\n\nНа это время свободного мастера нет. Напишите другое время — подберём слот.`;
      }
    } else if (parsed.booking && !client) {
      reply += `\n\nЧтобы записать вас, пришлите номер телефона.`;
    }
  } else {
    reply = `Здравствуйте! Я администратор «${s.org_name}». Могу подсказать цены, статус заказа и записать на ремонт.\n\nНапишите вопрос или номер телефона, чтобы я нашёл вашу карточку. Телефон сервиса: ${s.org_phone || "указан в настройках"}.`;
  }

  await sendReply(chatId, reply, userId, replyRows, mode);
  log(String(chatId), "out", reply);
  void booked;
}
