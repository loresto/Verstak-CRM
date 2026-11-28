"use server";

import { revalidatePath } from "next/cache";
import { sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { parseMarks, type DiagMarks } from "@/lib/diagnostics";
import type { Result } from "@/app/(app)/clients/actions";

export async function saveDiagnostic(
  orderId: number,
  marks: DiagMarks,
  comment: string
): Promise<Result> {
  const user = await requireUser();
  const order = sqlite.prepare("SELECT id FROM orders WHERE id = ?").get(orderId);
  if (!order) return { ok: false, error: "Наряд не найден" };

  const clean = parseMarks(JSON.stringify(marks));
  const text = String(comment || "").slice(0, 2000);

  sqlite
    .prepare(
      `INSERT INTO diagnostics (order_id, marks, comment, created_by, updated_at)
       VALUES (?, ?, ?, ?, datetime('now','localtime'))
       ON CONFLICT(order_id) DO UPDATE SET
         marks = excluded.marks,
         comment = excluded.comment,
         updated_at = datetime('now','localtime')`
    )
    .run(orderId, JSON.stringify(clean), text || null, user.id);

  logAction(user.id, "diagnostic.save", "order", orderId, {
    checked: Object.keys(clean).length,
  });
  revalidatePath(`/orders/${orderId}`);
  revalidatePath(`/orders/${orderId}/diagnostics`);
  return { ok: true, id: orderId };
}
