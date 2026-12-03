"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db, documents, orders, orderItems, sqlite } from "@/lib/db";
import { requireAdmin, requireUser, type SessionUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { addPayment } from "@/lib/payments";
import { nextOrderNumber } from "@/lib/queries";
import { readSettings } from "@/lib/settings";
import { notifyClient } from "@/lib/notify";
import { alertClosedWithDebt } from "@/lib/bot/alerts";
import { isAssignableMaster } from "@/lib/staff";
import { adjustStockForItem, syncItemStock } from "@/lib/stock";
import type { Result } from "@/app/(app)/clients/actions";

const orderSchema = z.object({
  client_id: z.coerce.number().int().positive("Выберите клиента"),
  vehicle_id: z.coerce.number().int().optional().or(z.literal(0)),
  master_id: z.coerce.number().int().positive("Выберите мастера"),
  complaint: z.string().trim().max(1000).optional().or(z.literal("")),
  note: z.string().trim().max(2000).optional().or(z.literal("")),
  mileage: z.string().optional().or(z.literal("")),
  discount: z.string().optional().or(z.literal("")),
  discount_pct: z.string().optional().or(z.literal("")),
});

/**
 * Скидка из формы: либо процент (тогда сумма считается от подытога), либо сумма в ₽.
 * Процент — источник истины для режима «%», сумма — для документов и всех итогов.
 */
function discountOf(raw: { discount?: string; discount_pct?: string }, subtotal: number) {
  const pct = Math.min(100, Math.max(0, Number(raw.discount_pct) || 0));
  const amount = Math.min(Math.max(0, subtotal), Math.max(0, Number(raw.discount) || 0));
  return { pct, discount: pct > 0 ? Math.round((subtotal * pct) / 100) : amount };
}

type Guard = { ok: true } | { ok: false; error: string };

/** Администратор работает со всеми нарядами, мастер — только со своими. */
function orderAccess(orderId: number, user: SessionUser): Guard {
  const row = db
    .select({ masterId: orders.masterId })
    .from(orders)
    .where(eq(orders.id, orderId))
    .get();
  if (!row) return { ok: false, error: "Наряд не найден" };
  if (user.role === "master" && row.masterId !== user.id) {
    return { ok: false, error: "Наряд назначен другому мастеру" };
  }
  return { ok: true };
}

/** Состав и суммы закрытого наряда менять нельзя: документы — снимок. */
function orderClosed(orderId: number): boolean {
  const row = db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)).get();
  return row?.status === "closed";
}

type NewItem = {
  kind: "service" | "part";
  refId: number | null;
  name: string;
  qty: number;
  price: number;
  cost?: number;
};

export async function createOrder(formData: FormData): Promise<Result> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Создавать наряды может администратор" };
  const parsed = orderSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  if (!isAssignableMaster(parsed.data.master_id)) {
    return { ok: false, error: "Наряд можно назначить только мастеру — администратор работу не выполняет" };
  }

  let items: NewItem[] = [];
  try {
    const raw = JSON.parse(String(formData.get("items") || "[]"));
    if (Array.isArray(raw)) {
      items = raw
        .filter((i) => i && typeof i.name === "string" && i.name.trim())
        .slice(0, 100)
        .map((i) => ({
          kind: i.kind === "part" ? "part" : "service",
          refId: Number(i.refId) || null,
          name: String(i.name).slice(0, 200),
          qty: Math.max(0.01, Number(i.qty) || 1),
          price: Math.max(0, Number(i.price) || 0),
          cost: Math.max(0, Number(i.cost) || 0),
        }));
    }
  } catch {
    return { ok: false, error: "Не удалось прочитать список работ" };
  }
  if (items.length === 0) return { ok: false, error: "Добавьте хотя бы одну работу или запчасть" };

  const d = parsed.data;
  const { pct, discount } = discountOf(
    d,
    items.reduce((s, i) => s + i.qty * i.price, 0)
  );
  const id = db.transaction((tx) => {
    const row = tx
      .insert(orders)
      .values({
        number: nextOrderNumber(),
        clientId: d.client_id,
        vehicleId: d.vehicle_id ? Number(d.vehicle_id) : null,
        masterId: d.master_id,
        status: "new",
        complaint: d.complaint || null,
        note: d.note || null,
        mileage: Number(d.mileage) || null,
        discount,
        discountPct: pct,
        startedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
      })
      .returning({ id: orders.id, number: orders.number })
      .get();

    items.forEach((i, idx) => {
      tx.insert(orderItems)
        .values({
          orderId: row.id,
          kind: i.kind,
          refId: i.refId,
          name: i.name,
          qty: i.qty,
          price: i.price,
          cost: i.cost ?? 0,
          sort: idx,
        })
        .run();
    });
    return row.id;
  });

  logAction(user.id, "order.create", "order", id);
  revalidatePath("/orders");
  revalidatePath("/");
  redirect(`/orders/${id}`);
}

export async function updateOrder(id: number, formData: FormData): Promise<Result> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Менять наряд может администратор" };
  const parsed = orderSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  if (!isAssignableMaster(d.master_id)) {
    return { ok: false, error: "Наряд можно назначить только мастеру — администратор работу не выполняет" };
  }

  // Сумма позиций берётся из базы: скидка в % должна считаться от актуального подытога.
  const sub = sqlite
    .prepare("SELECT COALESCE(SUM(qty * price), 0) AS s FROM order_items WHERE order_id = ?")
    .get(id) as { s: number };
  const { pct, discount } = discountOf(d, sub.s);

  db.update(orders)
    .set({
      clientId: d.client_id,
      vehicleId: d.vehicle_id ? Number(d.vehicle_id) : null,
      masterId: d.master_id,
      complaint: d.complaint || null,
      note: d.note || null,
      mileage: Number(d.mileage) || null,
      discount,
      discountPct: pct,
    })
    .where(eq(orders.id, id))
    .run();

  logAction(user.id, "order.update", "order", id);
  revalidatePath(`/orders/${id}`);
  revalidatePath("/orders");
  return { ok: true, id };
}

export async function setOrderStatus(id: number, status: string): Promise<Result> {
  const user = await requireUser();
  const allowed = ["new", "in_progress", "waiting", "ready", "closed", "canceled"];
  if (!allowed.includes(status)) return { ok: false, error: "Неизвестный статус" };

  if (user.role === "master") {
    const row = db
      .select({ masterId: orders.masterId })
      .from(orders)
      .where(eq(orders.id, id))
      .get();
    if (!row) return { ok: false, error: "Наряд не найден" };
    if (row.masterId !== user.id) return { ok: false, error: "Наряд назначен другому мастеру" };
    if (!["in_progress", "ready"].includes(status)) {
      return { ok: false, error: "Мастер может только начать работу или отметить готовность" };
    }
  }

  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  // Возврат из «Закрыт» очищает дату закрытия, повторное закрытие её не перезаписывает.
  const current = db.select({ closedAt: orders.closedAt }).from(orders).where(eq(orders.id, id)).get();
  const patch: Record<string, string | null> = {
    status,
    closedAt: status === "closed" ? (current?.closedAt ?? now) : null,
  };
  if (status === "in_progress") {
    const o = db.select({ startedAt: orders.startedAt }).from(orders).where(eq(orders.id, id)).get();
    if (!o?.startedAt) patch.startedAt = now;
  }

  db.update(orders).set(patch as never).where(eq(orders.id, id)).run();
  logAction(user.id, "order.status", "order", id, { status });
  // Закрыли с долгом — сразу подсказываем владельцу в MAX.
  if (status === "closed") void alertClosedWithDebt(id);
  revalidatePath(`/orders/${id}`);
  revalidatePath("/orders");
  revalidatePath("/");
  return { ok: true };
}

export async function addOrderItem(
  orderId: number,
  item: { kind: "service" | "part"; refId: number | null; name: string; qty: number; price: number; cost?: number }
): Promise<Result> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Менять состав наряда может администратор" };
  if (orderClosed(orderId)) return { ok: false, error: "Наряд закрыт — состав менять нельзя" };
  if (!item.name?.trim()) return { ok: false, error: "Пустое название" };
  const sort = sqlite
    .prepare("SELECT COALESCE(MAX(sort),0)+1 v FROM order_items WHERE order_id = ?")
    .get(orderId) as { v: number };
  db.insert(orderItems)
    .values({
      orderId,
      kind: item.kind,
      refId: item.refId,
      name: item.name.trim().slice(0, 200),
      qty: Math.max(0.01, Number(item.qty) || 1),
      price: Math.max(0, Number(item.price) || 0),
      cost: Math.max(0, Number(item.cost) || 0),
      sort: sort.v,
    })
    .run();
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

export async function updateOrderItem(
  orderId: number,
  itemId: number,
  patch: { qty?: number; price?: number; name?: string }
): Promise<Result> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Менять состав наряда может администратор" };
  if (orderClosed(orderId)) return { ok: false, error: "Наряд закрыт — состав менять нельзя" };
  const old = db
    .select({
      name: orderItems.name,
      qty: orderItems.qty,
      price: orderItems.price,
      kind: orderItems.kind,
      refId: orderItems.refId,
      done: orderItems.done,
    })
    .from(orderItems)
    .where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, orderId)))
    .get();
  if (!old) return { ok: false, error: "Позиция не найдена в этом наряде" };

  const values: Record<string, string | number> = {};
  if (patch.qty !== undefined) values.qty = Math.max(0.01, Number(patch.qty) || 1);
  if (patch.price !== undefined) values.price = Math.max(0, Number(patch.price) || 0);
  if (patch.name !== undefined && patch.name.trim()) values.name = patch.name.trim().slice(0, 200);
  if (Object.keys(values).length === 0) return { ok: true };
  db.update(orderItems)
    .set(values)
    .where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, orderId)))
    .run();

  // История правок: при споре с клиентом видно, что и на сколько меняли.
  const changes: Record<string, { from: string | number; to: string | number }> = {};
  for (const key of ["name", "qty", "price"] as const) {
    if (values[key] === undefined) continue;
    if (String(values[key]) !== String(old[key])) changes[key] = { from: old[key], to: values[key] };
  }
  if (Object.keys(changes).length) {
    logAction(user.id, "order.item_update", "order", orderId, { itemId, changes });
  }

  // Количество уже отмеченной запчасти меняет склад на разницу — остаток не расходится.
  if (values.qty !== undefined && old.kind === "part" && old.refId && old.done) {
    syncItemStock(itemId, Number(old.qty) - Number(values.qty), user.id);
  }

  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

/** Решение клиента по работе — попадает в дефектную ведомость. */
export async function setItemApproval(
  orderId: number,
  itemId: number,
  approval: "pending" | "approved" | "declined"
): Promise<Result> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Согласование ведёт администратор" };
  if (!["pending", "approved", "declined"].includes(approval)) {
    return { ok: false, error: "Неизвестное решение по работе" };
  }
  const row = db
    .select({ id: orderItems.id })
    .from(orderItems)
    .where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, orderId)))
    .get();
  if (!row) return { ok: false, error: "Позиция не найдена в этом наряде" };
  db.update(orderItems).set({ approval }).where(eq(orderItems.id, itemId)).run();
  logAction(user.id, "order.item_approval", "order", orderId, { itemId, approval });
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

export async function removeOrderItem(orderId: number, itemId: number): Promise<Result> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Менять состав наряда может администратор" };
  if (orderClosed(orderId)) return { ok: false, error: "Наряд закрыт — состав менять нельзя" };
  // Отмеченная запчасть возвращается на склад, иначе остаток остаётся списанным.
  const line = sqlite
    .prepare("SELECT kind, ref_id, done FROM order_items WHERE id = ? AND order_id = ?")
    .get(itemId, orderId) as { kind: string; ref_id: number | null; done: number } | undefined;
  if (line?.kind === "part" && line.ref_id && line.done) {
    adjustStockForItem(itemId, 1, user.id);
  }
  db.delete(orderItems)
    .where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, orderId)))
    .run();
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

/**
 * Отправить клиенту дефектную ведомость в MAX: по каждой работе — «Согласен»/«Отказ».
 * Клиент жмёт кнопку, наряд обновляется, админам приходит уведомление.
 */
export async function sendApprovalToClient(orderId: number): Promise<Result> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Отправляет администратор" };
  const order = sqlite
    .prepare("SELECT id, number, client_id FROM orders WHERE id = ?")
    .get(orderId) as { id: number; number: string; client_id: number | null } | undefined;
  if (!order) return { ok: false, error: "Наряд не найден" };
  if (!order.client_id) return { ok: false, error: "У наряда нет клиента" };

  const items = sqlite
    .prepare(
      `SELECT id, name, price FROM order_items
       WHERE order_id = ? AND COALESCE(approval, '') NOT IN ('approved', 'declined')
       ORDER BY id LIMIT 6`
    )
    .all(orderId) as { id: number; name: string; price: number }[];
  if (!items.length) return { ok: false, error: "Все позиции уже согласованы" };

  const rows = items.map((i) => [
    { type: "callback" as const, text: `✅ ${i.name.slice(0, 24)}`, payload: `appr:${i.id}:y` },
    { type: "callback" as const, text: "Отказ", payload: `appr:${i.id}:n` },
  ]);
  const ok = await notifyClient(
    order.client_id,
    `Наряд № ${order.number}: нужно ваше согласование.\n\n` +
      items.map((i) => `• ${i.name} — ${Math.round(i.price).toLocaleString("ru-RU")} ₽`).join("\n") +
      "\n\nНажмите по каждой позиции: согласны или нет.",
    { buttons: rows, dedupeKey: `appr-req:${order.id}:${items.length}` }
  );
  logAction(null, "order.approval_sent", "order", orderId, { items: items.length, ok });
  return ok ? { ok: true } : { ok: false, error: "Клиент не привязан к MAX" };
}

/** Срок поставки запчастей: клиент видит его в кабинете и получает сообщение. */
export async function savePartsEta(orderId: number, formData: FormData): Promise<Result> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Срок поставки ставит администратор" };
  const eta = String(formData.get("parts_eta") || "").trim().slice(0, 120);
  const order = sqlite.prepare("SELECT client_id FROM orders WHERE id = ?").get(orderId) as
    | { client_id: number | null }
    | undefined;
  if (!order) return { ok: false, error: "Наряд не найден" };
  db.update(orders).set({ partsEta: eta || null }).where(eq(orders.id, orderId)).run();
  if (order.client_id && eta) {
    await notifyClient(order.client_id, `Запчасти по вашему наряду заказаны. Ожидаем: ${eta}.`);
  }
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

export async function payOrder(
  orderId: number,
  amount: number,
  method: string
): Promise<Result> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Принимать оплату может администратор" };
  const order = db.select({ paid: orders.paid }).from(orders).where(eq(orders.id, orderId)).get();
  if (!order) return { ok: false, error: "Наряд не найден" };

  // Каждое поступление попадает в payments: касса и отчёты считаются по фактическим оплатам.
  const res = addPayment({ orderId, amount, method, userId: user.id });
  if (!res.ok) return res;

  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  revalidatePath("/cash");
  revalidatePath("/");
  return { ok: true };
}

export async function deleteOrderPhoto(id: number): Promise<Result> {
  const user = await requireUser();
  const row = sqlite
    .prepare("SELECT id, order_id, file, created_by FROM order_photos WHERE id = ?")
    .get(id) as { id: number; order_id: number; file: string; created_by: number | null } | undefined;
  if (!row) return { ok: false, error: "Фото не найдено" };
  if (user.role === "master" && row.created_by !== user.id) {
    return { ok: false, error: "Удалить фото может автор или администратор" };
  }
  sqlite.prepare("DELETE FROM order_photos WHERE id = ?").run(id);
  await fs
    .unlink(
      path.join(
        process.cwd(),
        "data",
        "uploads",
        "orders",
        String(row.order_id),
        path.basename(row.file)
      )
    )
    .catch(() => undefined);
  logAction(user.id, "order.photo.delete", "order", row.order_id, { photo: id });
  revalidatePath(`/orders/${row.order_id}`);
  return { ok: true };
}

/** Чек-лист приёмки автомобиля: отметки и комментарий мастером/администратором. */
export async function saveAcceptance(
  orderId: number,
  data: { items: Record<string, boolean>; comment: string }
): Promise<Result> {
  const user = await requireUser();
  const access = orderAccess(orderId, user);
  if (!access.ok) return access;
  const payload = JSON.stringify({
    items: data.items,
    comment: String(data.comment || "").slice(0, 500),
    at: new Date().toISOString().slice(0, 19).replace("T", " "),
    by: user.name,
  });
  sqlite.prepare("UPDATE orders SET acceptance = ? WHERE id = ?").run(payload, orderId);
  logAction(user.id, "order.acceptance", "order", orderId);
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

export async function deleteOrder(id: number): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Удалять наряды может только администратор" };
  const pays = sqlite.prepare("SELECT COUNT(*) c FROM payments WHERE order_id = ?").get(id) as { c: number };
  if (pays.c > 0) {
    return { ok: false, error: "По наряду есть оплаты — удаление запрещено. Отмените наряд, чтобы сохранить кассу." };
  }
  const docs = sqlite.prepare("SELECT COUNT(*) c FROM documents WHERE order_id = ?").get(id) as { c: number };
  if (docs.c > 0) {
    return { ok: false, error: "По наряду есть документы — удаление запрещено. Отмените наряд." };
  }
  // Запчасти, уже списанные по наряду, возвращаются на склад.
  const parts = sqlite
    .prepare("SELECT id FROM order_items WHERE order_id = ? AND kind = 'part' AND done = 1 AND ref_id IS NOT NULL")
    .all(id) as { id: number }[];
  for (const p of parts) adjustStockForItem(p.id, 1, user.id);
  db.delete(orders).where(eq(orders.id, id)).run();
  logAction(user.id, "order.delete", "order", id);
  revalidatePath("/orders");
  return { ok: true };
}

/** Фиксирует снимок наряда в документе — печать не зависит от будущих правок. */
export async function createDocument(
  orderId: number,
  kind: "act" | "invoice" | "contract" | "upd" | "warranty" | "defect"
) {
  const user = await requireAdmin();
  const s = readSettings();
  const o = sqlite
    .prepare(
      `SELECT o.*, c.name client_name, c.phone client_phone, c.kind client_kind,
              c.inn client_inn, c.kpp client_kpp, c.ogrn client_ogrn,
              c.legal_address client_legal_address, c.contact_name client_contact,
              v.plate, v.make, v.model, v.vin,
              u.name master_name
       FROM orders o LEFT JOIN clients c ON c.id=o.client_id
       LEFT JOIN vehicles v ON v.id=o.vehicle_id LEFT JOIN users u ON u.id=o.master_id
       WHERE o.id=?`
    )
    .get(orderId) as Record<string, unknown> | undefined;
  if (!o) return { ok: false as const, error: "Наряд не найден" };

  // Один документ каждого вида на наряд: повторный клик открывает уже созданный.
  const existing = sqlite
    .prepare("SELECT id FROM documents WHERE order_id = ? AND kind = ? ORDER BY id LIMIT 1")
    .get(orderId, kind) as { id: number } | undefined;
  if (existing) return { ok: true as const, id: existing.id, already: true as const };

  const items = sqlite
    .prepare("SELECT kind, name, qty, price, approval FROM order_items WHERE order_id=? ORDER BY sort,id")
    .all(orderId) as { kind: string; name: string; qty: number; price: number; approval: string }[];

  const subtotal = items.reduce((sum, i) => sum + i.qty * i.price, 0);
  const discount = Number(o.discount) || 0;
  const total = subtotal - discount;

  const prefixes = { act: "АКТ", invoice: "СЧ", contract: "ДГ", upd: "УПД", warranty: "ГТ", defect: "ДВ", receipt: "Чек" } as const;
  const number = `${prefixes[kind]}-${o.number}`;

  const payload = {
    org: {
      name: s.org_name,
      full_name: s.org_full_name,
      phone: s.org_phone,
      email: s.org_email,
      site: s.org_site,
      address: s.org_address,
      legal_address: s.org_legal_address,
      city: s.org_city,
      inn: s.org_inn,
      kpp: s.org_kpp,
      ogrn: s.org_ogrn || s.org_ogrnip,
      okpo: s.org_okpo,
      bank: s.org_bank,
      bik: s.org_bik,
      account: s.org_account,
      corr_account: s.org_corr_account,
      director: s.org_director,
      director_position: s.org_director_position,
      tax_note: s.org_tax_note,
    },
    order: {
      number: o.number,
      created_at: o.created_at,
      closed_at: o.closed_at,
      complaint: o.complaint,
      master: o.master_name,
      mileage: o.mileage,
    },
    client: {
      name: o.client_name,
      phone: o.client_phone,
      kind: o.client_kind,
      inn: o.client_inn,
      kpp: o.client_kpp,
      ogrn: o.client_ogrn,
      legal_address: o.client_legal_address,
      contact: o.client_contact,
    },
    vehicle: { plate: o.plate, make: o.make, model: o.model, vin: o.vin },
    items,
    subtotal,
    discount,
    total,
    paid: Number(o.paid) || 0,
  };

  const doc = db
    .insert(documents)
    .values({
      kind,
      orderId,
      number,
      total,
      payload: JSON.stringify(payload),
    })
    .returning({ id: documents.id })
    .get();

  logAction(user.id, "document.create", "document", doc.id, { kind, orderId });
  revalidatePath("/documents");
  revalidatePath(`/orders/${orderId}`);
  // Не уводим со страницы наряда: документ остаётся в блоке «Документы» справа.
  return { ok: true as const, id: doc.id, already: false as const };
}
