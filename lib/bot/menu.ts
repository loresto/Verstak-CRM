/**
 * Кнопки (inline-клавиатура) в ответах MAX-бота.
 *
 * Любой callback-payload вида «cmd:…» бот обрабатывает как сообщение клиента
 * с этим текстом — поэтому кнопки переиспользуют все существующие команды
 * («мои записи», «да», номер окна, оценка) без отдельной логики.
 *
 * Каждый ответ уходит новым сообщением вниз (lib/bot/panel.ts). Меню короткое:
 * 2 кнопки в ряду и не больше 4 рядов, чтобы на телефоне не пришлось листать.
 * Админ и мастер, переключившись в клиентское меню, всегда видят кнопку возврата
 * в свои разделы — раньше она пропадала до перезапуска диалога.
 */
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { adminRows, isAdminUser } from "@/lib/bot/admin";
import type { MaxButton } from "@/lib/max";
import { renderPanel, type BotMode } from "@/lib/bot/panel";

const MAX_KB_ROWS = 12;

/** Постоянное меню клиента: главные действия и подтверждение номера. */
export const MENU_ROWS: MaxButton[][] = [
  [
    { type: "callback", text: "📋 Мои записи", payload: "cmd:мои записи" },
    { type: "callback", text: "🛠 Записаться", payload: "cmd:записаться" },
  ],
  [
    { type: "callback", text: "📄 Статус заказа", payload: "cmd:статус заказа" },
    { type: "callback", text: "👤 Кабинет", payload: "cmd:кабинет" },
  ],
  [{ type: "request_contact", text: "📱 Подтвердить номер" }],
];

/** Меню мастера: день, работы, зарплата — и выход в клиентское меню. */
export const MASTER_ROWS: MaxButton[][] = [
  [
    { type: "callback", text: "📆 Мой день", payload: "cmd:мой день" },
    { type: "callback", text: "🧰 Мои работы", payload: "cmd:мои работы" },
  ],
  [
    { type: "callback", text: "💰 Зарплата", payload: "cmd:моя зарплата" },
    { type: "callback", text: "⬅️ Меню клиента", payload: "cmd:клиент" },
  ],
];

/** Главное админ-меню (оставлено для проверочных скриптов). */
export const ADMIN_ROWS: MaxButton[][] = adminRows("panel");

/** Ряд «оценка» для просьбы оценить ремонт. */
export const RATE_ROWS: MaxButton[][] = [
  [1, 2, 3, 4, 5].map((n) => ({ type: "callback", text: `${n}★`, payload: `cmd:${n}` })),
];

/** Нижние ряды под ответом — зависят от режима диалога. */
export function menuRows(mode: BotMode = "client"): MaxButton[][] {
  if (mode === "admin") {
    return [
      [
        { type: "callback", text: "⚙️ Разделы", payload: "cmd:админка" },
        { type: "callback", text: "⬅️ Меню клиента", payload: "cmd:клиент" },
      ],
    ];
  }
  if (mode === "master") return MASTER_ROWS;
  return MENU_ROWS;
}

/**
 * Возврат в свои разделы: админ и мастер в клиентском режиме не должны терять
 * доступ к админке/работам — кнопка добавляется к любому клиентскому ответу.
 */
function roleRows(userId?: string): MaxButton[][] {
  if (!userId) return [];
  const rows: MaxButton[][] = [];
  if (isAdminUser(userId, readSettings(["bot_admin_max_id"]).bot_admin_max_id)) {
    rows.push([{ type: "callback", text: "⚙️ Админ-меню", payload: "cmd:админка" }]);
  }
  const staff = sqlite
    .prepare("SELECT 1 FROM users WHERE max_id = ? AND active = 1 LIMIT 1")
    .get(userId);
  if (staff) {
    rows.push([
      { type: "callback", text: "📆 Мой день", payload: "cmd:мой день" },
      { type: "callback", text: "🧰 Мои работы", payload: "cmd:мои работы" },
    ]);
  }
  return rows;
}

/**
 * Контекстные кнопки под конкретным ответом + постоянное меню внизу
 * (меню идёт последним — ближе к полю ввода).
 */
export function buttonsFor(reply: string, mode: BotMode = "client"): MaxButton[][] {
  const rows: MaxButton[][] = [];

  // Подтверждение действия («Отменить запись? … Ответьте «да» или «нет»»).
  if (/Ответьте «да» или «нет»/.test(reply)) {
    rows.push([
      { type: "callback", text: "✅ Да", payload: "cmd:да" },
      { type: "callback", text: "↩️ Нет", payload: "cmd:нет" },
    ]);
  }

  // Нумерованный выбор («1) окно», «1) запись») — только в списках с выбором.
  if (/Свободные окна|Ваши записи/.test(reply)) {
    const nums = [...reply.matchAll(/^(\d{1,2})\)/gm)]
      .map((m) => Number(m[1]))
      .filter((n) => n >= 1 && n <= 9)
      .slice(0, 9);
    if (nums.length) {
      rows.push(
        nums.map((n) => ({ type: "callback", text: String(n), payload: `cmd:${n}` }))
      );
    }
  }

  // Просьба об оценке ремонта — звёзды вместо набора цифры.
  if (/от 1 до 5/.test(reply)) rows.push(...RATE_ROWS);

  return [...rows, ...menuRows(mode)].slice(0, MAX_KB_ROWS);
}

/**
 * Ответ клиенту/админу/мастеру: текст + карточки новым сообщением.
 * chatId берём из входящего сообщения; userId нужен для возврата в свои разделы.
 */
export function sendReply(
  chatId: string,
  text: string,
  userId?: string,
  /** Явные кнопки (сценарии записи, админ-меню, работы мастера). */
  explicitRows?: MaxButton[][],
  /** Режим диалога; boolean оставлен для старых вызовов (true = админ). */
  modeOrAdmin: BotMode | boolean = "client"
): ReturnType<typeof renderPanel> {
  const mode: BotMode =
    typeof modeOrAdmin === "boolean" ? (modeOrAdmin ? "admin" : "client") : modeOrAdmin;
  // В админке явные ряды уже содержат навигацию — не дублируем её.
  const rows = (
    explicitRows
      ? mode === "admin"
        ? explicitRows
        : [...explicitRows, ...menuRows(mode)]
      : buttonsFor(text, mode)
  ).slice(0, MAX_KB_ROWS);
  // Админ/мастер в клиентском режиме должен иметь выход в свои разделы.
  const withRole = mode === "client" ? [...rows, ...roleRows(userId)] : rows;
  return renderPanel({ chatId, userId, text, rows: withRole });
}
