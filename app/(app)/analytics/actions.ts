"use server";

import { requireUser } from "@/lib/auth";
import { aiInfo, askAI } from "@/lib/ai";
import { analytics, monthForecast, upcomingLoad, weekPlanFact } from "@/lib/analytics";
import { readSettings } from "@/lib/settings";
import { sqlite } from "@/lib/db";
import { money } from "@/lib/utils";
import { logAction } from "@/lib/audit";
import { systemInsights } from "@/lib/insights";

export type AnalyticsAdvice = {
  ok: boolean;
  answer?: string;
  error?: string;
  model?: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Разбор периода с ИИ. Все цифры и прогноз считаются в коде по базе,
 * модель получает готовый текст и только объясняет, что это значит.
 * Так ответ остаётся проверяемым: суммы не придумываются.
 */
export async function analyticsAdvice(from: string, to: string): Promise<AnalyticsAdvice> {
  const me = await requireUser();
  if (me.role === "master") {
    return { ok: false, error: "Разбор доступен администратору и приёмщику" };
  }
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    return { ok: false, error: "Некорректный период" };
  }

  // Общий дневной лимит, чтобы локальная модель не молотила без остановки.
  const limit = Math.max(1, Number(readSettings(["ai_daily_limit"]).ai_daily_limit) || 200);
  const used = (
    sqlite
      .prepare(
        "SELECT COUNT(*) c FROM audit_log WHERE user_id = ? AND action = 'analytics.advice' AND date(created_at) = date('now','localtime')"
      )
      .get(me.id) as { c: number }
  ).c;
  if (used >= limit) {
    return { ok: false, error: `Дневной лимит ${limit} запросов к ИИ исчерпан — продолжим завтра` };
  }

  const a = analytics(from, to);
  const f = monthForecast();
  const up = upcomingLoad();
  const w = weekPlanFact();
  const s = readSettings(["org_name"]);
  const signals = systemInsights()
    .filter((i) => i.level === "danger" || i.level === "warning")
    .slice(0, 4);

  const brief = [
    `Период: ${from} — ${to}`,
    `Выручка: ${money(a.revenue.total)} (${a.revenue.count} платежей)`,
    `Средний чек: ${money(a.orders.avgCheck)}; закрыто нарядов: ${a.orders.closed}; создано: ${a.orders.created}; отменено: ${a.orders.canceled}`,
    `Срок ремонта: ${a.orders.avgHours == null ? "нет данных" : `${a.orders.avgHours} ч`}`,
    `Записи: ${a.bookings.total}, конверсия в наряд ${a.bookings.conversion}%`,
    `Новые клиенты: ${a.clients.newCount}; повторные: ${a.clients.repeat} (${a.clients.repeatShare}%); LTV ${money(a.clients.ltv)}`,
    `Работы: ${money(a.works.revenue)}; запчасти: ${money(a.parts.revenue)}, себестоимость ${money(a.parts.cost)}`,
    `Долг клиентов: ${money(a.debt)}; по срокам: ${a.debtAging
      .map((d) => `${d.label} — ${money(d.amount)} (${d.count} нар.)`)
      .join(", ")}`,
    `Гарантия: ${a.warranty.orders} нарядов, себестоимость ${money(a.warranty.cost)}`,
    `Оценки клиентов: ${a.ratings.count ? `${a.ratings.avg} из 5 (${a.ratings.count} шт.)` : "нет"}`,
    `Отказы от работ: ${a.approvals.declined} на ${money(a.approvals.declinedSum)}; согласовано ${a.approvals.approved} на ${money(a.approvals.approvedSum)}`,
    `Топ работ: ${
      a.topWorks
        .slice(0, 4)
        .map((w) => `${w.name} (${w.uses}×, ${money(w.avg)})`)
        .join("; ") || "нет"
    }`,
    `Загрузка: самый занятый день — ${a.load.busiestDay ?? "нет данных"}; пик — ${
      a.load.busiestHour != null ? `${a.load.busiestHour}:00` : "нет"
    }; записи по дням: ${a.load.byWeekday.map((d) => `${d.label} ${d.bookings}`).join(", ")}`,
    `База клиентов по давности последнего визита: за последние 90 дней приезжали ${a.clientBase.active90} клиентов; 91–180 дней назад — ${a.clientBase.days91to180}; 181–365 дней назад — ${a.clientBase.days181to365}; больше года назад — ${a.clientBase.older365}; совсем без нарядов — ${a.clientBase.never}`,
    `Месяц ${f.month}: факт ${money(f.earned)} за ${f.daysPassed} дн., темп ${money(f.perDay)}/день, прогноз ${money(f.projected)}${f.goal ? `, цель ${money(f.goal)}, нужно ${money(f.neededPerDay)}/день` : ", цель не задана"}`,
    `Уже в календаре: завтра ${up.tomorrowCount} записей на ${money(up.tomorrowValue)} по прайсу; 7 дней — ${up.weekCount} на ${money(up.weekValue)}`,
    `План-факт записи на неделю (${w.from}–${w.to}): ${w.occupied} из ${w.capacity} окон занято (${w.loadPct}%), записей ${w.bookings}, отмен ${w.canceled}, неявок ${w.noShow}; по дням: ${w.days
      .map((d) => `${d.label} ${d.occupied}/${d.capacity}`)
      .join(", ")}`,
    `Недозагрузка по дням: ${w.days
      .slice()
      .sort((x, y) => y.underload - x.underload)
      .slice(0, 3)
      .map((d) => `${d.label} — ${d.underloadHours} ч свободно`)
      .join(", ")}`,
    signals.length
      ? `Сигналы CRM: ${signals.map((i) => `${i.title}${i.detail ? ` (${i.detail})` : ""}`).join("; ")}`
      : "Сигналов, требующих внимания, нет",
  ].join("\n");

  const system = `Ты — аналитик автосервиса «${s.org_name || "Автосервис"}». Тебе даны точные цифры из CRM за выбранный период и прогноз, уже посчитанный по базе.
Задача: объяснить, что эти цифры значат для будущего, и что делать дальше.
Правила:
- Опирайся только на цифры ниже. Не придумывай новые суммы, клиентов и события.
- Прогноз месяца и загрузки уже посчитан — не пересчитывай его по-своему, ссылайся на него.
- Не путай определения: «конверсия» — доля записей, по которым создан наряд; «активны до 90 дней» — клиенты с визитом за последние 90 дней; «без визитов» — карточки без нарядов. Ноль в одном сегменте базы не значит, что базы нет: смотри все сегменты.
- Ответ — три коротких блока: «Прогноз», «Риски», «Что сделать». В каждом 1–3 пункта с конкретными цифрами из данных.
- Пиши по-русски, коротко, без вступлений, без markdown и без жирного текста. Пункты — простой строкой через «—».
Данные:
${brief}`;

  const answer = await askAI(
    [
      { role: "system", content: system },
      { role: "user", content: "Что нас ждёт до конца месяца и на чём сфокусироваться?" },
    ],
    { temperature: 0.25, maxTokens: 700 }
  );

  if (!answer) {
    return {
      ok: false,
      error: `ИИ не ответил. Проверьте модель в настройках (${aiInfo().model}). Цифры прогноза выше посчитаны по базе и точны.`,
    };
  }

  // Модель любит markdown — интерфейс его не рендерит, поэтому чистим разметку.
  const clean = answer
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "— ")
    .trim();

  logAction(me.id, "analytics.advice", "analytics", undefined, { from, to });
  return { ok: true, answer: clean, model: aiInfo().model };
}
