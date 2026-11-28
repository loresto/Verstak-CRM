import { ORDER_STATUSES, type OrderStatus } from "@/lib/constants";

export type BroadcastTemplate = {
  key: string;
  label: string;
  hint: string;
  text: string;
};

/** Шаблоны сообщений. Плейсхолдеры подставляются под конкретного клиента и его машину. */
export const BROADCAST_TEMPLATES: BroadcastTemplate[] = [
  {
    key: "ready",
    label: "Машина готова",
    hint: "Наряд закрыт, пора забирать",
    text:
      "Здравствуйте, {имя}! Ваш автомобиль {авто} готов к выдаче.\n" +
      "Наряд №{наряд}, к оплате {сумма} ₽.\n" +
      "Ждём вас: {адрес}. Часы работы: {график}.\n" +
      "{сервис}, {телефон}",
  },
  {
    key: "status",
    label: "Статус ремонта",
    hint: "Что сейчас с машиной",
    text:
      "{имя}, добрый день! Статус вашего автомобиля {авто}: {статус}.\n" +
      "Наряд №{наряд}, итог {сумма} ₽.\n" +
      "Вопросы — {телефон}. {сервис}",
  },
  {
    key: "tires",
    label: "Шиномонтаж",
    hint: "Сезонная смена шин",
    text:
      "{имя}, добрый день! Уже пора сменить шины на {авто}.\n" +
      "Запишитесь удобным способом: {телефон}. Работаем {график}.\n" +
      "{сервис}",
  },
  {
    key: "to",
    label: "Пора на ТО",
    hint: "Напоминание о плановом обслуживании",
    text:
      "{имя}, добрый день! Пора на плановое ТО для {авто}.\n" +
      "Запишитесь: {телефон}. Работаем {график}.\n" +
      "{сервис}",
  },
  {
    key: "custom",
    label: "Своё сообщение",
    hint: "Свободный текст",
    text: "",
  },
];

export const PLACEHOLDERS = [
  "{имя}",
  "{авто}",
  "{наряд}",
  "{сумма}",
  "{статус}",
  "{сервис}",
  "{телефон}",
  "{адрес}",
  "{график}",
];

export type RenderContext = {
  name: string;
  car?: string | null;
  plate?: string | null;
  orderNumber?: string | null;
  total?: number | null;
  status?: string | null;
  orgName: string;
  phone: string;
  address: string;
  hours: string;
};

function carLabel(ctx: RenderContext) {
  const car = (ctx.car || "").replace(String(ctx.plate || ""), "").trim();
  const parts = [car, ctx.plate].filter(Boolean);
  return parts.length ? parts.join(" · ") : "ваш автомобиль";
}

function statusLabel(status?: string | null) {
  if (!status) return "в работе";
  return ORDER_STATUSES[status as OrderStatus]?.label ?? status;
}

/** Подставляет данные клиента и машины в шаблон. Неизвестные плейсхолдеры остаются как есть. */
export function renderTemplate(text: string, ctx: RenderContext): string {
  const map: Record<string, string> = {
    "{имя}": (ctx.name || "").split(" ")[0] || "",
    "{авто}": carLabel(ctx),
    "{наряд}": ctx.orderNumber || "—",
    "{сумма}": ctx.total != null ? ctx.total.toLocaleString("ru-RU") : "—",
    "{статус}": statusLabel(ctx.status),
    "{сервис}": ctx.orgName || "Автосервис",
    "{телефон}": ctx.phone || "",
    "{адрес}": ctx.address || "",
    "{график}": ctx.hours || "",
  };
  let out = text;
  for (const [key, value] of Object.entries(map)) out = out.split(key).join(value);
  // Если имени нет, строка начиналась бы с запятой — убираем ее.
  return out
    .replace(/^,\s*/gm, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
