"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, bookings, orders, orderItems, services, sqlite } from "@/lib/db";
import { requireStaff, requireUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { nextOrderNumber } from "@/lib/queries";
import { isAssignableMaster } from "@/lib/staff";
import { findFreeSlots, nearestSlotHint, postsFromSettings } from "@/lib/slots";
import { mastersAbsentOn } from "@/lib/queries";
import { readSettings } from "@/lib/settings";
import type { FreeSlot } from "@/lib/types";
import { notifyMasterBooking } from "@/lib/bot/booking-notify";
import { alertLateCancel } from "@/lib/bot/alerts";
import type { Result } from "@/app/(app)/clients/actions";

const schema = z.object({
  client_id: z.coerce.number().int().positive("Выберите клиента"),
  vehicle_id: z.coerce.number().int().optional().or(z.literal(0)),
  master_id: z.coerce.number().int().positive("Выберите мастера"),
  service_id: z.coerce.number().int().optional().or(z.literal(0)),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Укажите дату"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Укажите время"),
  duration: z.coerce.number().int().min(5).max(600),
  post: z.coerce.number().int().min(1).max(6).default(1),
  status: z.enum(["new", "confirmed", "done", "canceled", "no_show"]),
  comment: z.string().trim().max(600).optional().or(z.literal("")),
});

function parse(formData: FormData) {
  return schema.safeParse(Object.fromEntries(formData));
}

function minutes(value: string) {
  const [h, m] = value.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Часы работы и запрет прошлого — для ручной записи. */
function timeProblem(date: string, time: string, duration: number, allowPast = false): string | null {
  const s = readSettings(["work_start", "work_end"]);
  const start = minutes(s.work_start || "09:00");
  const end = minutes(s.work_end || "20:00");
  const at = minutes(time);
  if (at < start || at + duration > end) {
    return `Запись вне часов работы (${s.work_start}–${s.work_end})`;
  }
  const when = new Date(`${date}T${time}:00`);
  if (Number.isNaN(when.getTime())) return "Неверная дата или время";
  if (!allowPast && when.getTime() < Date.now() - 60_000) {
    return "Нельзя записать на прошедшее время";
  }
  return null;
}

function vehicleBelongsTo(clientId: number, vehicleId: number | null | undefined): boolean {
  if (!vehicleId) return true;
  const row = sqlite.prepare("SELECT client_id FROM vehicles WHERE id = ?").get(vehicleId) as
    | { client_id: number }
    | undefined;
  return row?.client_id === clientId;
}

function overlapsColumn(
  column: "master_id" | "post",
  value: number,
  startAt: string,
  duration: number,
  exceptId: number | null
) {
  // «Не приехал» время освобождает: окно можно занять снова.
  const row = sqlite
    .prepare(
      `SELECT b.id, b.start_at, c.name AS client_name FROM bookings b
       LEFT JOIN clients c ON c.id = b.client_id
       WHERE b.${column} = ? AND b.status NOT IN ('canceled','no_show')
         AND b.id != ?
         AND datetime(replace(b.start_at,'T',' ')) < datetime(replace(?,'T',' '), '+' || ? || ' minutes')
         AND datetime(replace(b.start_at,'T',' '), '+' || b.duration || ' minutes') > datetime(replace(?,'T',' '))
       LIMIT 1`
    )
    .get(value, exceptId ?? 0, startAt, duration, startAt) as
    | { id: number; start_at: string; client_name: string | null }
    | undefined;
  return row;
}

/** Свободные окна под запись: длительность, пост и мастер — по желанию. */
export async function findSlots(opts: {
  duration?: number;
  post?: number;
  masterId?: number;
}): Promise<{ ok: true; slots: FreeSlot[] } | { ok: false; error: string }> {
  await requireUser();
  const duration = Number(opts.duration) || 60;
  const slots = findFreeSlots({
    duration,
    post: opts.post ? Number(opts.post) : undefined,
    masterId: opts.masterId ? Number(opts.masterId) : undefined,
    days: 14,
    limit: 16,
  });
  return { ok: true, slots };
}

export async function createBooking(formData: FormData): Promise<Result> {
  const user = await requireUser();
  const parsed = parse(formData);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const startAt = `${d.date}T${d.time}`;
  if (!isAssignableMaster(d.master_id)) {
    return { ok: false, error: "Запись можно поставить только мастеру — выберите мастера из списка" };
  }
  // Отпуск и выходные мастера: запись на эти дни не ставим.
  if (mastersAbsentOn(d.date).includes(d.master_id)) {
    return { ok: false, error: "Мастер отсутствует в этот день — выберите другого или другую дату" };
  }
  const posts = postsFromSettings();
  if (!posts.includes(d.post)) {
    return { ok: false, error: `Пост ${d.post} недоступен: в сервисе посты ${posts.join(", ")}` };
  }
  if (d.vehicle_id && !vehicleBelongsTo(d.client_id, Number(d.vehicle_id))) {
    return { ok: false, error: "Автомобиль принадлежит другому клиенту" };
  }
  const timeError = timeProblem(d.date, d.time, d.duration);
  if (timeError) return { ok: false, error: timeError };

  const clashMaster = overlapsColumn("master_id", d.master_id, startAt, d.duration, null);
  if (clashMaster) {
    return {
      ok: false,
      error: `У мастера уже есть запись в это время (${clashMaster.start_at.slice(11, 16)}, ${clashMaster.client_name || "клиент"}).${nearestSlotHint({ duration: d.duration, masterId: d.master_id })}`,
    };
  }
  const clashPost = overlapsColumn("post", d.post, startAt, d.duration, null);
  if (clashPost) {
    return {
      ok: false,
      error: `Пост ${d.post} занят в это время (${clashPost.start_at.slice(11, 16)}, ${clashPost.client_name || "клиент"}).${nearestSlotHint({ duration: d.duration, post: d.post })}`,
    };
  }

  const r = db
    .insert(bookings)
    .values({
      clientId: d.client_id,
      vehicleId: d.vehicle_id ? Number(d.vehicle_id) : null,
      masterId: d.master_id,
      serviceId: d.service_id ? Number(d.service_id) : null,
      startAt,
      duration: d.duration,
      post: d.post,
      status: d.status,
      comment: d.comment || null,
      source: "manual",
    })
    .returning({ id: bookings.id })
    .get();

  logAction(user.id, "booking.create", "booking", r.id, { startAt });
  if (d.status !== "canceled") void notifyMasterBooking(r.id, "new");
  revalidatePath("/bookings");
  revalidatePath("/");
  return { ok: true, id: r.id };
}

export async function updateBooking(id: number, formData: FormData): Promise<Result> {
  const user = await requireUser();
  const parsed = parse(formData);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const startAt = `${d.date}T${d.time}`;
  if (!isAssignableMaster(d.master_id)) {
    return { ok: false, error: "Запись можно поставить только мастеру — выберите мастера из списка" };
  }
  // Отпуск и выходные мастера: запись на эти дни не ставим.
  if (mastersAbsentOn(d.date).includes(d.master_id)) {
    return { ok: false, error: "Мастер отсутствует в этот день — выберите другого или другую дату" };
  }
  const posts = postsFromSettings();
  if (!posts.includes(d.post)) {
    return { ok: false, error: `Пост ${d.post} недоступен: в сервисе посты ${posts.join(", ")}` };
  }
  if (d.vehicle_id && !vehicleBelongsTo(d.client_id, Number(d.vehicle_id))) {
    return { ok: false, error: "Автомобиль принадлежит другому клиенту" };
  }
  const timeError = timeProblem(d.date, d.time, d.duration, true);
  if (timeError) return { ok: false, error: timeError };

  if (d.status !== "canceled") {
    const clashMaster = overlapsColumn("master_id", d.master_id, startAt, d.duration, id);
    if (clashMaster) {
      return {
        ok: false,
        error: `Пересечение по мастеру: запись в ${clashMaster.start_at.slice(11, 16)} (${clashMaster.client_name || "клиент"}).${nearestSlotHint({ duration: d.duration, masterId: d.master_id })}`,
      };
    }
    const clashPost = overlapsColumn("post", d.post, startAt, d.duration, id);
    if (clashPost) {
      return {
        ok: false,
        error: `Пост ${d.post} занят: запись в ${clashPost.start_at.slice(11, 16)} (${clashPost.client_name || "клиент"}).${nearestSlotHint({ duration: d.duration, post: d.post })}`,
      };
    }
  }

  const before = sqlite
    .prepare("SELECT start_at, master_id, status FROM bookings WHERE id = ?")
    .get(id) as { start_at: string; master_id: number | null; status: string } | undefined;

  db.update(bookings)
    .set({
      clientId: d.client_id,
      vehicleId: d.vehicle_id ? Number(d.vehicle_id) : null,
      masterId: d.master_id,
      serviceId: d.service_id ? Number(d.service_id) : null,
      startAt,
      duration: d.duration,
      post: d.post,
      status: d.status,
      comment: d.comment || null,
    })
    .where(eq(bookings.id, id))
    .run();

  logAction(user.id, "booking.update", "booking", id);
  if (before) {
    if (d.status === "canceled" && before.status !== "canceled") {
      void notifyMasterBooking(id, "canceled");
      void alertLateCancel(id, "правка в CRM");
    } else if (before.start_at !== startAt || before.master_id !== d.master_id) {
      void notifyMasterBooking(id, "moved", `Было: ${before.start_at.replace("T", ", ")}`);
    }
  }
  revalidatePath("/bookings");
  revalidatePath("/");
  return { ok: true, id };
}

export async function setBookingStatus(id: number, status: string): Promise<Result> {
  const user = await requireUser();
  if (!["new", "confirmed", "done", "canceled", "no_show"].includes(status)) {
    return { ok: false, error: "Неизвестный статус" };
  }
  const before = sqlite.prepare("SELECT status FROM bookings WHERE id = ?").get(id) as
    | { status: string }
    | undefined;
  db.update(bookings)
    .set({ status: status as "new" })
    .where(eq(bookings.id, id))
    .run();
  logAction(user.id, "booking.status", "booking", id, { status });
  if (status === "canceled" && before?.status !== "canceled") {
    void notifyMasterBooking(id, "canceled");
    void alertLateCancel(id, "CRM");
  }
  revalidatePath("/bookings");
  revalidatePath("/");
  return { ok: true };
}

export async function deleteBooking(id: number): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Удалять записи может только администратор" };
  // Удалённая запись для мастера — та же отмена: освободилось время.
  void notifyMasterBooking(id, "canceled");
  db.delete(bookings).where(eq(bookings.id, id)).run();
  logAction(user.id, "booking.delete", "booking", id);
  revalidatePath("/bookings");
  return { ok: true };
}

/** Запись → заказ-наряд. Услуга переносится позицией, запись помечается выполненной. */
export async function bookingToOrder(id: number) {
  const user = await requireStaff();
  const b = sqlite.prepare("SELECT * FROM bookings WHERE id = ?").get(id) as
    | {
        id: number;
        client_id: number | null;
        vehicle_id: number | null;
        master_id: number | null;
        service_id: number | null;
        status: string;
        comment: string | null;
      }
    | undefined;
  if (!b) return { ok: false, error: "Запись не найдена" };
  if (!["new", "confirmed"].includes(b.status)) {
    return { ok: false, error: "Наряд создаётся из новой или подтверждённой записи" };
  }

  const existing = sqlite
    .prepare("SELECT id, status FROM orders WHERE booking_id = ? ORDER BY id DESC LIMIT 1")
    .get(id) as { id: number; status: string } | undefined;
  if (existing && existing.status !== "canceled") redirect(`/orders/${existing.id}`);

  const number = nextOrderNumber();
  const order = db
    .insert(orders)
    .values({
      number,
      clientId: b.client_id,
      vehicleId: b.vehicle_id,
      masterId: b.master_id,
      bookingId: b.id,
      status: "new",
      complaint: b.comment,
      startedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
    })
    .returning({ id: orders.id })
    .get();

  if (b.service_id) {
    const s = db.select().from(services).where(eq(services.id, b.service_id)).get();
    if (s) {
      db.insert(orderItems)
        .values({
          orderId: order.id,
          kind: "service",
          refId: s.id,
          name: s.name,
          qty: 1,
          price: s.price,
          sort: 0,
        })
        .run();
    }
  }

  db.update(bookings).set({ status: "done" }).where(eq(bookings.id, id)).run();
  logAction(user.id, "booking.to_order", "order", order.id, { bookingId: id });
  revalidatePath("/bookings");
  revalidatePath("/orders");
  redirect(`/orders/${order.id}`);
}
