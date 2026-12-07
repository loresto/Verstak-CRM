/**
 * Отметка выполненных работ — общая логика для сайта (/work) и MAX-бота.
 *
 * Здесь нет "use server" и revalidatePath: серверное действие сайта оборачивает
 * функцию и обновляет кэш страниц, бот вызывает её напрямую из своего процесса.
 */
import { and, eq } from "drizzle-orm";
import { db, orderItems, orders, sqlite } from "@/lib/db";
import { notifyAdminMax, notifyClient } from "@/lib/notify";
import { adjustStockForItem } from "@/lib/stock";
import { money } from "@/lib/utils";
import { todayISO } from "@/lib/date";
import { payButtons } from "@/lib/pay";

export type WorkActor = { id: number; name: string; role: string };

export type ToggleResult = {
  ok: boolean;
  error?: string;
  /** Итоговый прогресс наряда, % */
  progress?: number;
  orderId?: number;
  /** Новая отметка: true — работа выполнена, false — отметку сняли */
  nextDone?: boolean;
};

type Ctx = {
  item_id: number;
  order_id: number;
  master_id: number | null;
  done: number;
  item_name: string;
  item_kind: string;
  order_status: string;
  number: string;
  client_name: string | null;
  plate: string | null;
  master_name: string | null;
  notified_ready: number;
};

/** Переключает «выполнено» у позиции наряда с проверками прав и статуса наряда. */
export async function toggleItemDone(itemId: number, actor: WorkActor): Promise<ToggleResult> {
  const ctx = sqlite
    .prepare(
      `SELECT i.id AS item_id, i.order_id, i.done, i.name AS item_name, i.kind AS item_kind, o.master_id,
              o.number, o.status AS order_status, o.notified_ready,
              c.name AS client_name, v.plate, u.name AS master_name
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       LEFT JOIN users u ON u.id = o.master_id
       WHERE i.id = ?`
    )
    .get(itemId) as Ctx | undefined;

  if (!ctx) return { ok: false, error: "Работа не найдена" };
  if (actor.role === "master" && ctx.master_id !== actor.id) {
    return { ok: false, error: "Этот наряд назначен другому мастеру" };
  }
  if (ctx.order_status === "closed") {
    return { ok: false, error: "Наряд закрыт — отметки изменять нельзя" };
  }

  const nextDone = ctx.done ? 0 : 1;
  // Процент зарплаты фиксируется на момент отметки — история не меняется при смене %.
  // Запчасти мастеру не оплачиваются (материал — доход сервиса), процент — только за работы.
  const payPct =
    nextDone && ctx.item_kind === "service"
      ? Number(
          (
            sqlite
              .prepare("SELECT pay_percent v FROM users WHERE id = ?")
              .get(ctx.master_id ?? actor.id) as { v: number } | undefined
          )?.v || 0
        )
      : null;

  db.update(orderItems)
    .set({
      done: nextDone,
      doneAt: nextDone ? new Date().toISOString().slice(0, 19).replace("T", " ") : null,
      // Наряд мог отметить администратор — работа всё равно принадлежит мастеру наряда.
      doneBy: nextDone ? (ctx.master_id ?? actor.id) : null,
      donePercent: payPct,
    })
    .where(eq(orderItems.id, itemId))
    .run();

  // Запчасть из каталога списывается со склада при отметке и возвращается при её снятии.
  if (ctx.item_kind === "part") {
    const part = adjustStockForItem(itemId, nextDone ? -1 : 1, actor.id);
    if (part && part.stock < 0) {
      await notifyAdminMax(
        `🔴 Склад в минусе: ${part.name}\nОстаток ${part.stock} — запчасть списали по наряду, а на складе её не было.\nПроверьте приход или инвентаризацию.`,
        `stock-negative:${part.id}:${todayISO()}`
      );
    }
    if (part && part.stock <= part.min_qty) {
      await notifyAdminMax(
        `⚠️ Мало на складе: ${part.name}\nОстаток ${part.stock}, минимум ${part.min_qty}` +
          (part.supplier ? `, поставщик ${part.supplier}` : "") +
          `\nПора заказать.`,
        `stock-low:${part.id}:${todayISO()}`
      );
    }
  }

  const stats = sqlite
    .prepare(
      "SELECT COUNT(*) total, SUM(done) done, COALESCE(SUM(qty*price),0) sum FROM order_items WHERE order_id = ?"
    )
    .get(ctx.order_id) as { total: number; done: number; sum: number };
  const doneCount = Number(stats.done || 0);
  const progress = stats.total ? Math.round((doneCount / stats.total) * 100) : 0;
  const remaining = sqlite
    .prepare("SELECT name FROM order_items WHERE order_id = ? AND done = 0 ORDER BY sort, id LIMIT 5")
    .all(ctx.order_id) as { name: string }[];

  // Первая отметка переводит наряд в «В работе» — администратор видит, что мастер приступил.
  if (nextDone && ctx.order_status === "new" && progress < 100) {
    db.update(orders).set({ status: "in_progress" }).where(eq(orders.id, ctx.order_id)).run();
  }

  if (progress === 100 && stats.total > 0) {
    db.update(orders)
      .set({ status: "ready", notifiedReady: 1 })
      .where(eq(orders.id, ctx.order_id))
      .run();

    if (!ctx.notified_ready) {
      await notifyAdminMax(
        `✅ Наряд № ${ctx.number} выполнен на 100%.\n` +
          `Клиент: ${ctx.client_name || "—"}${ctx.plate ? `, ${ctx.plate}` : ""}\n` +
          `Мастер: ${ctx.master_name || actor.name}\n` +
          `Работ и материалов: ${stats.total}, сумма ${money(stats.sum)}.\n` +
          `Наряд готов к выдаче — проверьте в CRM.`
      );
      // Клиент узнаёт о готовности сам, без звонка.
      const clientRow = sqlite
        .prepare("SELECT client_id FROM orders WHERE id = ?")
        .get(ctx.order_id) as { client_id: number | null } | undefined;
      await notifyClient(
        clientRow?.client_id ?? null,
        `🚗 Ваш автомобиль${ctx.plate ? ` ${ctx.plate}` : ""} готов к выдаче.\n` +
          `Наряд № ${ctx.number}, к оплате ${money(Math.max(0, stats.sum))}.\n` +
          `Приезжайте в рабочее время — машина ждёт вас.`,
        { dedupeKey: `ready:${ctx.order_id}`, buttons: payButtons(stats.sum) }
      );
    }
  } else if (ctx.notified_ready) {
    // Мастер снял отметку — возвращаем наряд в работу, флаг готовности сбрасываем.
    db.update(orders)
      .set({ status: "in_progress", notifiedReady: 0 })
      .where(eq(orders.id, ctx.order_id))
      .run();
  }

  // Каждая отметка — короткое сообщение администратору: видно, кто и что сделал.
  if (progress < 100) {
    await notifyAdminMax(
      `${nextDone ? "🔧" : "↩️"} ${ctx.master_name || actor.name} ${nextDone ? "отметил" : "снял отметку"}: ${ctx.item_name}\n` +
        `Наряд № ${ctx.number} · ${ctx.client_name || "—"}${ctx.plate ? `, ${ctx.plate}` : ""}\n` +
        `Готово ${doneCount} из ${stats.total} — ${progress}%.\n` +
        (remaining.length
          ? `Осталось: ${remaining.map((r) => r.name).join("; ")}${remaining.length === 5 ? "…" : ""}`
          : "Все работы отмечены.")
    );
  }

  return { ok: true, progress, orderId: ctx.order_id, nextDone: Boolean(nextDone) };
}

/** Отметить все работы наряда выполненными (кнопка «Всё готово»). */
export async function markAllItemsDone(orderId: number, actor: WorkActor): Promise<{ ok: boolean; error?: string }> {
  const order = sqlite
    .prepare(
      `SELECT o.*, u.name master_name, c.name client_name, v.plate
       FROM orders o LEFT JOIN users u ON u.id=o.master_id
       LEFT JOIN clients c ON c.id=o.client_id LEFT JOIN vehicles v ON v.id=o.vehicle_id
       WHERE o.id = ?`
    )
    .get(orderId) as
    | {
        id: number;
        number: string;
        master_id: number | null;
        status: string;
        client_name: string | null;
        plate: string | null;
        master_name: string | null;
      }
    | undefined;
  if (!order) return { ok: false, error: "Наряд не найден" };
  if (actor.role === "master" && order.master_id !== actor.id) {
    return { ok: false, error: "Наряд назначен другому мастеру" };
  }
  if (order.status === "closed") {
    return { ok: false, error: "Наряд закрыт — отметки изменять нельзя" };
  }

  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  const pct = Number(
    (
      sqlite
        .prepare("SELECT pay_percent v FROM users WHERE id = ?")
        .get(order.master_id ?? actor.id) as { v: number } | undefined
    )?.v || 0
  );
  // Уже выполненные позиции не трогаем: их дата и процент — история зарплаты.
  db.update(orderItems)
    .set({ done: 1, doneAt: now, doneBy: order.master_id ?? actor.id, donePercent: pct })
    .where(and(eq(orderItems.orderId, orderId), eq(orderItems.kind, "service"), eq(orderItems.done, 0)))
    .run();
  // Запчасти отмечаются выполненными, но без процента: мастеру они не начисляются.
  const partItems = sqlite
    .prepare("SELECT id FROM order_items WHERE order_id = ? AND kind = 'part' AND done = 0")
    .all(orderId) as { id: number }[];
  db.update(orderItems)
    .set({ done: 1, doneAt: now, doneBy: order.master_id ?? actor.id, donePercent: 0 })
    .where(and(eq(orderItems.orderId, orderId), eq(orderItems.kind, "part"), eq(orderItems.done, 0)))
    .run();
  for (const p of partItems) adjustStockForItem(p.id, -1, actor.id);
  db.update(orders).set({ status: "ready", notifiedReady: 1 }).where(eq(orders.id, orderId)).run();

  const total = sqlite
    .prepare("SELECT COALESCE(SUM(qty*price),0) sum, COUNT(*) c FROM order_items WHERE order_id = ?")
    .get(orderId) as { sum: number; c: number };

  await notifyAdminMax(
    `✅ Наряд № ${order.number} полностью выполнен.\n` +
      `Клиент: ${order.client_name || "—"}${order.plate ? `, ${order.plate}` : ""}\n` +
      `Мастер: ${order.master_name || actor.name}\n` +
      `Работ и материалов: ${total.c}, сумма ${money(total.sum)}.\n` +
      `Готов к выдаче.`
  );

  return { ok: true };
}
