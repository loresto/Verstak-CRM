import { db, settings, sqlite } from "@/lib/db";
import { inArray } from "drizzle-orm";

export const SETTING_DEFAULTS: Record<string, string> = {
  org_name: "Автосервис",
  org_full_name: "",
  org_phone: "",
  org_address: "",
  org_legal_address: "",
  org_city: "",
  org_inn: "",
  org_kpp: "",
  org_ogrn: "",
  org_ogrnip: "",
  org_okpo: "",
  org_email: "",
  org_site: "",
  org_director: "",
  org_director_position: "Директор",
  org_bank: "",
  org_bik: "",
  org_account: "",
  org_corr_account: "",
  org_tax_note: "",
  work_start: "09:00",
  work_end: "20:00",
  slot_min: "30",
  default_duration: "60",
  /** Посты сервиса: номера через запятую. Меняются в настройках, а не в коде. */
  posts: "1,2",
  ai_base_url: "http://127.0.0.1:11434/v1",
  ai_model: "gemma4:e2b",
  ai_key: "ollama",
  ai_timeout: "90",
  ai_keep_alive: "10m",
  /** Сколько вопросов ассистенту можно задать за день на пользователя */
  ai_daily_limit: "200",
  bot_token: "",
  /** Ник бота для deep link (max.ru/<ник>) — узнаётся из MAX API, не отображаемое имя */
  bot_username: "",
  bot_enabled: "0",
  bot_admin_max_id: "",
  /** Несколько администраторов бота: id через запятую */
  bot_admin_max_ids: "",
  /** Ссылка на отзывы (Яндекс Карты и т.п.) */
  review_url: "",
  /** Оплата по СБП: номер получателя (10 цифр) и банк */
  pay_sbp_phone: "9221396909",
  pay_sbp_bank: "Ozon Банк",
  /** Платёжная ссылка банка; {сумма} заменяется на сумму наряда */
  pay_sbp_link: "",
  /** Печатать QR оплаты в документах: 1 — да, 0 — нет */
  pay_qr_docs: "0",
  /** Скидка в наряде без администратора: больше лимита согласует только админ */
  max_discount_pct: "10",
  backup_keep_days: "30",
  digest_morning: "1",
  digest_weekly: "1",
  digest_morning_last: "",
  digest_weekly_last: "",
  bot_notify_admin: "1",
  bot_reminder_hours: "2",
  /** Публичный адрес CRM (для ссылок клиентам): https://crm.example.ru */
  public_url: "",
  /** Ссылка на карточку организации в Яндекс Картах / Яндекс Бизнесе */
  org_maps_url: "",
  /** Онлайн-запись с публичной страницы: 1 — включена */
  online_booking: "1",
  bot_rating: "1",
  /** Время последнего запуска воркера из CRM — защита от двойного старта */
  bot_started: "",
  maint_km: "10000",
  maint_months: "12",
  print_printer: "",
  /** Отдельный принтер для актов и счетов А4; пусто — общий print_printer. */
  print_printer_a4: "",
  print_agent_seen: "",
  health_alert_at: "",
  /** Время последнего запуска агента из CRM — защита от двойного старта */
  print_agent_started: "",
  bot_persona:
    "Ты — вежливый администратор автосервиса. Отвечай коротко, по-русски, помогай записаться на ремонт и узнать статус заказа. Не выдумывай факты: если данных нет — предложи позвонить в сервис.",
};

export type SettingsMap = Record<string, string>;

export function readSettings(keys?: string[]): SettingsMap {
  const rows = keys?.length
    ? db.select().from(settings).where(inArray(settings.key, keys)).all()
    : db.select().from(settings).all();
  const out: SettingsMap = { ...SETTING_DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export function setSettings(patch: Record<string, string>) {
  const stmt = sqlite.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  );
  sqlite.transaction(() => {
    for (const [k, v] of Object.entries(patch)) stmt.run(k, String(v ?? ""));
  })();
}

export function setting(key: string) {
  return readSettings([key])[key] ?? "";
}
