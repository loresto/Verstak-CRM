/** Человеческие подписи для журнала действий (audit_log). */

export const AUDIT_ACTIONS: Record<string, string> = {
  login: "Вход в систему",
  login_failed: "Неудачная попытка входа",
  login_blocked: "Вход заблокирован (перебор пароля)",
  "order.create": "Создан наряд",
  "order.update": "Изменён наряд",
  "order.status": "Сменён статус наряда",
  "order.payment": "Принята оплата",
  "order.delete": "Удалён наряд",
  "order.item_approval": "Согласование работ с клиентом",
  "print_agent.start": "Запущен агент печати",
  "bot.start": "Запущен воркер MAX-бота",
  "item.add": "Добавлена позиция",
  "item.update": "Изменена позиция",
  "item.remove": "Удалена позиция",
  "booking.create": "Создана запись",
  "booking.update": "Изменена запись",
  "booking.status": "Сменён статус записи",
  "booking.delete": "Удалена запись",
  "booking.cancel_client": "Запись отменена клиентом (MAX)",
  "booking.move_client": "Запись перенесена клиентом (MAX)",
  "client.create": "Создан клиент",
  "client.update": "Изменён клиент",
  "client.favorite": "Изменено избранное клиента",
  "client.delete": "Удалён клиент",
  "vehicle.create": "Добавлен автомобиль",
  "vehicle.update": "Изменён автомобиль",
  "vehicle.delete": "Удалён автомобиль",
  "service.create": "Добавлена работа",
  "service.update": "Изменена работа",
  "service.archive": "Скрыта работа",
  "part.create": "Добавлена запчасть",
  "part.update": "Изменена запчасть",
  "part.archive": "Скрыта запчасть",
  "document.create": "Создан документ",
  "document.print": "Документ отправлен на печать",
  "diagnostic.save": "Сохранена диагностика",
  "settings.org": "Изменены реквизиты",
  "settings.requisites": "Изменены банковские реквизиты",
  "settings.hours": "Изменён график",
  "settings.ai": "Изменены настройки ИИ",
  "settings.print": "Изменён принтер для печати",
  "user.create": "Создан сотрудник",
  "user.update": "Изменён сотрудник",
  "user.enable": "Сотрудник включён",
  "user.disable": "Сотрудник отключён",
  "user.password": "Сменён пароль сотрудника",
  "user.self_password": "Сменён свой пароль",
  "bot.settings": "Изменены настройки бота",
  "bot.unlink": "Отвязан телефон от бота",
  "broadcast.send": "Рассылка клиентам",
  "broadcast.status": "Отправлен статус машины",
};

export const AUDIT_ENTITIES: Record<string, string> = {
  order: "Наряд",
  client: "Клиент",
  vehicle: "Автомобиль",
  service: "Работа",
  part: "Запчасть",
  document: "Документ",
  booking: "Запись",
  user: "Сотрудник",
  bot_link: "Привязка MAX",
  broadcast: "Рассылка",
};

export function actionLabel(action: string) {
  return AUDIT_ACTIONS[action] ?? action;
}

export function entityLabel(entity: string | null) {
  if (!entity) return "—";
  return AUDIT_ENTITIES[entity] ?? entity;
}

/** Куда ведёт сущность в интерфейсе (если есть страница). */
export function entityHref(entity: string | null, id: number | null): string | null {
  if (!entity || !id) return null;
  switch (entity) {
    case "order":
      return `/orders/${id}`;
    case "client":
      return `/clients/${id}`;
    case "document":
      return `/documents/${id}`;
    case "service":
    case "part":
      return "/catalog";
    case "booking":
      return "/bookings";
    case "broadcast":
      return "/broadcast";
    default:
      return null;
  }
}
