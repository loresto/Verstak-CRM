"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, parts, services, sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { notifyAdminMax } from "@/lib/notify";
import { inventoryPart, receivePart, setPartStock, stockMoves, type StockMove } from "@/lib/stock";
import type { Result } from "@/app/(app)/clients/actions";

const serviceSchema = z.object({
  name: z.string().trim().min(2, "Укажите название").max(150),
  category: z.string().trim().max(60).optional().or(z.literal("")),
  subcategory: z.string().trim().max(80).optional().or(z.literal("")),
  price: z.coerce.number().min(0).max(10_000_000),
  duration: z.coerce.number().int().min(5).max(600),
  active: z.coerce.number().optional(),
});

export async function saveService(id: number | null, formData: FormData): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Прайс меняет администратор" };
  const parsed = serviceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const v = parsed.data;
  const values = {
    name: v.name,
    category: v.category || "Работы",
    subcategory: v.subcategory || "",
    price: v.price,
    duration: v.duration,
    active: v.active ? 1 : 0,
  };
  if (id) db.update(services).set(values).where(eq(services.id, id)).run();
  else db.insert(services).values(values).run();
  logAction(user.id, id ? "service.update" : "service.create", "service", id ?? undefined);
  revalidatePath("/catalog");
  return { ok: true, id: id ?? undefined };
}

export async function deleteService(id: number): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Удаляет администратор" };
  db.update(services).set({ active: 0 }).where(eq(services.id, id)).run();
  logAction(user.id, "service.archive", "service", id);
  revalidatePath("/catalog");
  return { ok: true };
}

const partSchema = z.object({
  name: z.string().trim().min(2, "Укажите название").max(150),
  sku: z.string().trim().max(60).optional().or(z.literal("")),
  price: z.coerce.number().min(0).max(10_000_000),
  cost: z.coerce.number().min(0).max(10_000_000).optional(),
  stock: z.coerce.number().min(0).max(1_000_000).optional(),
  min_qty: z.coerce.number().min(0).max(1_000_000).optional(),
  supplier: z.string().trim().max(120).optional().or(z.literal("")),
  active: z.coerce.number().optional(),
});

export async function savePart(id: number | null, formData: FormData): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Склад меняет администратор" };
  const parsed = partSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const v = parsed.data;
  const values = {
    name: v.name,
    sku: v.sku || null,
    price: v.price,
    cost: v.cost ?? 0,
    stock: v.stock ?? 0,
    minQty: v.min_qty ?? 0,
    supplier: v.supplier || null,
    active: v.active ? 1 : 0,
  };
  if (id) {
    const before = sqlite.prepare("SELECT stock FROM parts WHERE id = ?").get(id) as
      | { stock: number }
      | undefined;
    // Остаток в карточке — ручная правка, она тоже попадает в журнал движений.
    db.update(parts).set({ ...values, stock: before?.stock ?? values.stock }).where(eq(parts.id, id)).run();
    if (before && Number(before.stock) !== Number(values.stock)) {
      setPartStock(id, values.stock, user.id);
    }
  } else {
    const created = db.insert(parts).values(values).returning({ id: parts.id }).get();
    if (values.stock > 0) {
      changeStockOnCreate(created.id, values.stock, user.id);
    }
  }
  logAction(user.id, id ? "part.update" : "part.create", "part", id ?? undefined);
  revalidatePath("/catalog");
  return { ok: true, id: id ?? undefined };
}

/** Первый остаток новой запчасти — тоже приход, чтобы журнал сходился с сальдо. */
function changeStockOnCreate(partId: number, qty: number, userId: number) {
  sqlite.prepare("UPDATE parts SET stock = 0 WHERE id = ?").run(partId);
  receivePart(partId, qty, { note: "Начальный остаток", userId });
}

/** Принять поставку по запчасти: количество, закупочная цена, поставщик. */
export async function receivePartStock(partId: number, formData: FormData): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Склад принимает администратор" };
  const qty = Number(formData.get("qty"));
  const cost = Number(formData.get("cost")) || null;
  const supplier = String(formData.get("supplier") || "").trim() || null;
  const note = String(formData.get("note") || "").trim() || null;
  if (!Number.isFinite(qty) || qty <= 0) return { ok: false, error: "Укажите количество больше нуля" };
  const part = receivePart(partId, qty, { cost, supplier, note, userId: user.id });
  if (!part) return { ok: false, error: "Запчасть не найдена" };
  logAction(user.id, "part.receive", "part", partId, { qty, stock: part.stock });
  revalidatePath("/catalog");
  return { ok: true, id: partId };
}

/** Инвентаризация: фактический остаток, расхождение остаётся в журнале. */
export async function inventoryPartStock(partId: number, formData: FormData): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Инвентаризацию делает администратор" };
  const fact = Number(formData.get("fact"));
  const note = String(formData.get("note") || "").trim() || null;
  if (!Number.isFinite(fact) || fact < 0) return { ok: false, error: "Укажите фактический остаток" };
  const part = inventoryPart(partId, fact, { note, userId: user.id });
  if (!part) return { ok: false, error: "Запчасть не найдена" };
  logAction(user.id, "part.inventory", "part", partId, { fact, stock: part.stock });
  revalidatePath("/catalog");
  return { ok: true, id: partId };
}

/** История движений по запчасти для карточки склада. */
export async function partHistory(partId: number): Promise<StockMove[]> {
  await requireUser();
  return stockMoves(partId, 12);
}

/** Отметить, что запчасть заказана у поставщика, и напомнить администратору. */
export async function orderPart(id: number): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Заказ делает администратор" };
  const part = sqlite
    .prepare("SELECT name, stock, min_qty, supplier FROM parts WHERE id = ?")
    .get(id) as { name: string; stock: number; min_qty: number; supplier: string | null } | undefined;
  if (!part) return { ok: false, error: "Запчасть не найдена" };
  sqlite.prepare("UPDATE parts SET ordered_at = datetime('now','localtime') WHERE id = ?").run(id);
  logAction(user.id, "part.order", "part", id, { stock: part.stock });
  await notifyAdminMax(
    `📦 Заказ поставщику: ${part.name}\nОстаток ${part.stock}, минимум ${part.min_qty}${part.supplier ? `, поставщик ${part.supplier}` : ""}`
  );
  revalidatePath("/catalog");
  return { ok: true };
}

export async function deletePart(id: number): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Удаляет администратор" };
  db.update(parts).set({ active: 0 }).where(eq(parts.id, id)).run();
  logAction(user.id, "part.archive", "part", id);
  revalidatePath("/catalog");
  return { ok: true };
}
