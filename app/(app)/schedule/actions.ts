"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, staffAbsences } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import type { Result } from "@/app/(app)/clients/actions";

const schema = z.object({
  user_id: z.coerce.number().int().positive("Выберите мастера"),
  date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Укажите дату начала"),
  date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Укажите дату окончания"),
  kind: z.enum(["vacation", "sick", "off"]).default("vacation"),
  note: z.string().trim().max(200).optional().or(z.literal("")),
});

/** Отметить отпуск, больничный или выходной мастера. */
export async function addAbsence(formData: FormData): Promise<Result> {
  const me = await requireStaff();
  if (me.role === "master") return { ok: false, error: "График ведёт приёмщик или администратор" };

  const parsed = schema.safeParse({
    user_id: formData.get("user_id"),
    date_from: formData.get("date_from"),
    date_to: formData.get("date_to"),
    kind: formData.get("kind") || "vacation",
    note: formData.get("note") || "",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message || "Проверьте поля" };

  const d = parsed.data;
  if (d.date_to < d.date_from) return { ok: false, error: "Дата окончания раньше начала" };
  const days = (new Date(`${d.date_to}T00:00`).getTime() - new Date(`${d.date_from}T00:00`).getTime()) / 86400000;
  if (days > 120) return { ok: false, error: "Слишком длинный период — до 120 дней" };

  const row = db
    .insert(staffAbsences)
    .values({
      userId: d.user_id,
      dateFrom: d.date_from,
      dateTo: d.date_to,
      kind: d.kind,
      note: d.note || null,
    })
    .returning({ id: staffAbsences.id })
    .get();

  logAction(me.id, "schedule.absence", "user", d.user_id, d);
  revalidatePath("/schedule");
  revalidatePath("/bookings");
  return { ok: true, id: row.id };
}

/** Убрать отсутствие — например, отпуск перенесли. */
export async function deleteAbsence(id: number): Promise<void> {
  const me = await requireStaff();
  if (me.role === "master") return;
  db.delete(staffAbsences).where(eq(staffAbsences.id, id)).run();
  logAction(me.id, "schedule.absence_delete", "staff_absence", id);
  revalidatePath("/schedule");
  revalidatePath("/bookings");
}
