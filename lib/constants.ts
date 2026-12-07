export const ORDER_STATUSES = {
  new: { label: "Новый", tone: "slate" },
  in_progress: { label: "В работе", tone: "blue" },
  waiting: { label: "Ожидание запчастей", tone: "amber" },
  ready: { label: "Готов к выдаче", tone: "violet" },
  closed: { label: "Закрыт", tone: "green" },
  canceled: { label: "Отменён", tone: "red" },
} as const;

export type OrderStatus = keyof typeof ORDER_STATUSES;

export const ORDER_STATUS_LIST = Object.entries(ORDER_STATUSES).map(([value, v]) => ({
  value: value as OrderStatus,
  ...v,
}));

export const BOOKING_STATUSES = {
  new: { label: "Новая", tone: "amber" },
  confirmed: { label: "Подтверждена", tone: "blue" },
  done: { label: "Выполнена", tone: "green" },
  canceled: { label: "Отменена", tone: "red" },
  no_show: { label: "Не приехал", tone: "slate" },
} as const;

export type BookingStatus = keyof typeof BOOKING_STATUSES;

export const BOOKING_STATUS_LIST = Object.entries(BOOKING_STATUSES).map(([value, v]) => ({
  value: value as BookingStatus,
  ...v,
}));

export const PAYMENTS = {
  cash: "Наличные",
  card: "Карта",
  transfer: "Перевод",
  account: "Безнал / счёт",
} as const;

export const DOC_TYPES = {
  act: "Акт выполненных работ",
  invoice: "Счёт на оплату",
  contract: "Договор-заказ",
  upd: "УПД (универсальный передаточный документ)",
  warranty: "Гарантийный талон",
  defect: "Дефектная ведомость",
  receipt: "Товарный чек",
} as const;

/** Решение клиента по работе — печатается в дефектной ведомости. */
export const ITEM_APPROVALS = {
  pending: "Не согласовано",
  approved: "Согласовано",
  declined: "Отказ",
} as const;

export type ItemApproval = keyof typeof ITEM_APPROVALS;

export const ROLES = { admin: "Администратор", manager: "Приёмщик", master: "Мастер" } as const;
export const ROLE_LIST = [
  { value: "admin", label: ROLES.admin },
  { value: "manager", label: ROLES.manager },
  { value: "master", label: ROLES.master },
] as const;

/** Аудитории рассылки: только клиенты с привязкой к MAX-боту. */
export const BROADCAST_KINDS = [
  { value: "ready", label: "Готовы к выдаче", hint: "Наряды со статусом «Готов к выдаче»" },
  { value: "active", label: "В работе", hint: "Все клиенты с активными нарядами" },
  { value: "tires", label: "Шиномонтаж", hint: "Кто уже делал шины — сезонная рассылка" },
  { value: "inactive", label: "Давно не были", hint: "Нет нарядов больше 180 дней" },
  { value: "one_visit", label: "Были один раз", hint: "Ровно один наряд за всё время — самый конверсионный список для возврата" },
  { value: "vip", label: "Крупный чек", hint: "Оплатили от 30 000 ₽ — премиальные работы и персональное предложение" },
  { value: "debt", label: "С долгом", hint: "Есть непогашенный остаток по наряду — вежливое напоминание" },
  { value: "all", label: "Все клиенты", hint: "Все, у кого есть привязка к MAX" },
] as const;

export type BroadcastKind = (typeof BROADCAST_KINDS)[number]["value"];

export const DURATIONS = [30, 60, 90, 120, 180, 240, 480];

/** Чек-лист контроля качества перед выдачей: без всех пунктов наряд не закрыть. */
export const QUALITY_ITEMS = [
  { key: "tools", label: "Инструмент убран, диагностика вытащена" },
  { key: "bolts", label: "Проверена затяжка болтов" },
  { key: "test_drive", label: "Тест-драйв выполнен" },
  { key: "old_parts", label: "Старые запчасти в машине" },
] as const;
