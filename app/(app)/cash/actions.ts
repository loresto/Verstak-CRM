"use server";

import { revalidatePath } from "next/cache";
import { sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { addPayment } from "@/lib/payments";

/** Ручной платёж без наряда: предоплата, аренда, услуга мимо заказ-наряда. */
export async function addManualPayment(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Принимать оплату может администратор" };

  const amount = Number(formData.get("amount"));
  const method = String(formData.get("method") || "cash");
  const note = String(formData.get("note") || "").trim();
  const clientId = Number(formData.get("client_id")) || null;

  const res = addPayment({ orderId: null, amount, method, note, userId: user.id, clientId });
  if (!res.ok) return res;

  revalidatePath("/cash");
  revalidatePath("/");
  return { ok: true };
}

/** Сторно ошибочного платежа: сумма возвращается в долг наряда и попадает в журнал. */
export async function deletePayment(id: number): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Сторно делает администратор" };

  const p = sqlite
    .prepare("SELECT id, order_id, amount, method FROM payments WHERE id = ?")
    .get(id) as { id: number; order_id: number | null; amount: number; method: string } | undefined;
  if (!p) return { ok: false, error: "Платёж не найден" };

  sqlite.transaction(() => {
    sqlite.prepare("DELETE FROM payments WHERE id = ?").run(id);
    if (p.order_id) {
      sqlite
        .prepare("UPDATE orders SET paid = ROUND(MAX(0, COALESCE(paid,0) - ?), 2) WHERE id = ?")
        .run(Number(p.amount) || 0, p.order_id);
    }
  })();

  logAction(user.id, "payment.delete", "order", p.order_id || undefined, {
    payment: p.id,
    amount: p.amount,
    method: p.method,
  });
  revalidatePath("/cash");
  revalidatePath("/");
  if (p.order_id) revalidatePath(`/orders/${p.order_id}`);
  return { ok: true };
}
