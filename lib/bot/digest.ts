/**
 * Дайджесты владельцу в MAX: утренняя сводка и итоги недели.
 * Вызываются из цикла бота; даты последних отправок хранятся в settings,
 * поэтому перезапуск бота не приводит к повторной отправке.
 */
import { sqlite } from "@/lib/db";
import { readSettings, setSettings } from "@/lib/settings";
import { notifyAdminMax } from "@/lib/notify";
import { revenueBetween } from "@/lib/payments";
import { fmtDate, fmtTime } from "@/lib/date";
import { money } from "@/lib/utils";
import { lowStock } from "@/lib/stock";
import { waitingCount } from "@/lib/waitlist";
import { agentHints } from "@/lib/insights";

function localDate(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function morningText(): string {
  const today = localDate();
  const bookings = sqlite
    .prepare(
      `SELECT b.start_at, b.post, c.name client, s.name service
       FROM bookings b LEFT JOIN clients c ON c.id=b.client_id LEFT JOIN services s ON s.id=b.service_id
       WHERE date(b.start_at) = ? AND b.status <> 'canceled' ORDER BY b.start_at`
    )
    .all(today) as { start_at: string; post: number; client: string | null; service: string | null }[];

  const ready = Number(
    (sqlite.prepare("SELECT COUNT(*) c FROM orders WHERE status = 'ready'").get() as { c: number }).c
  );
  const inWork = Number(
    (sqlite.prepare("SELECT COUNT(*) c FROM orders WHERE status = 'in_progress'").get() as { c: number }).c
  );
  const debt = sqlite
    .prepare(
      `SELECT COALESCE(SUM(COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid),0) s
       FROM orders o WHERE o.status <> 'canceled'
         AND COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid > 0.5`
    )
    .get() as { s: number };

  const low = lowStock();

  const lines = [
    `☀️ ${fmtDate(today)} · сводка`,
    "",
    bookings.length
      ? `Записей сегодня: ${bookings.length}\n` +
        bookings
          .slice(0, 6)
          .map((b) => `  ${fmtTime(b.start_at)} · пост ${b.post} · ${b.client || "клиент"} — ${b.service || "ремонт"}`)
          .join("\n")
      : "Записей на сегодня нет.",
    "",
    `В работе: ${inWork} · готовы к выдаче: ${ready}`,
    `Долги: ${money(Number(debt.s))}`,
    waitingCount() ? `В листе ожидания: ${waitingCount()}` : "",
    low.length ? `⚠️ Мало на складе: ${low.slice(0, 4).map((p) => p.name).join(", ")}` : "",
    // Подсказки агента: сигналы из lib/insights, без ИИ — чтобы цифры были точными.
    ...(agentHints(3).length ? ["", "💡 На что посмотреть:", ...agentHints(3).map((h) => `  ${h}`)] : []),
  ];

  return lines.filter((l) => l !== "").join("\n").replace(/\n{3,}/g, "\n\n");
}

export function weeklyText(): string {
  const to = localDate();
  const fromDate = new Date();
  fromDate.setDate(fromDate.getDate() - 6);
  const from = localDate(fromDate);

  const revenue = revenueBetween(from, to);
  const closed = Number(
    (sqlite.prepare("SELECT COUNT(*) c FROM orders WHERE status='closed' AND date(closed_at) BETWEEN ? AND ?").get(from, to) as { c: number }).c
  );
  const newClients = Number(
    (sqlite.prepare("SELECT COUNT(*) c FROM clients WHERE date(created_at) BETWEEN ? AND ?").get(from, to) as { c: number }).c
  );
  const works = sqlite
    .prepare(
      `SELECT i.name, COUNT(*) c FROM order_items i JOIN orders o ON o.id=i.order_id
       WHERE i.kind='service' AND i.done=1 AND date(i.done_at) BETWEEN ? AND ?
       GROUP BY i.name ORDER BY c DESC LIMIT 3`
    )
    .all(from, to) as { name: string; c: number }[];
  const salary = sqlite
    .prepare(
      `SELECT COALESCE(SUM(i.qty*i.price*COALESCE(i.done_percent, u.pay_percent,0)/100.0),0) s
       FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN users u ON u.id=o.master_id
       WHERE i.kind='service' AND i.done=1 AND date(i.done_at) BETWEEN ? AND ?`
    )
    .get(from, to) as { s: number };

  return [
    `📊 Итоги недели ${fmtDate(from)} — ${fmtDate(to)}`,
    "",
    `Выручка: ${money(revenue.total)} · закрытых нарядов: ${closed}`,
    closed ? `Средний чек: ${money(revenue.total / closed)}` : "",
    `Новых клиентов: ${newClients}`,
    works.length ? `Топ работ: ${works.map((w) => `${w.name} (${w.c})`).join(", ")}` : "",
    `Начислено мастерам: ${money(Number(salary.s))}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Проверка расписания: утром — сводка, в понедельник — недельный отчёт.
 * Часовой пояс — локальный (как везде в CRM).
 */
export async function runDigest(): Promise<void> {
  const s = readSettings(["digest_morning", "digest_weekly", "digest_morning_last", "digest_weekly_last"]);
  const now = new Date();
  const today = localDate(now);

  if (s.digest_morning !== "0" && now.getHours() >= 8 && s.digest_morning_last !== today) {
    const ok = await notifyAdminMax(morningText(), `digest-morning:${today}`);
    if (ok) setSettings({ digest_morning_last: today });
  }

  if (s.digest_weekly !== "0" && now.getDay() === 1 && now.getHours() >= 9 && s.digest_weekly_last !== today) {
    const ok = await notifyAdminMax(weeklyText(), `digest-weekly:${today}`);
    if (ok) setSettings({ digest_weekly_last: today });
  }
}
