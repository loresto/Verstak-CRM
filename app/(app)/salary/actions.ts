"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { approvePayroll, payPayroll, payrollSummary, revokePayroll } from "@/lib/payroll";
import { sqlite } from "@/lib/db";
import { maxSend } from "@/lib/max";
import { money } from "@/lib/utils";
import type { Result } from "@/app/(app)/clients/actions";

async function adminId(): Promise<number | null> {
  const me = await requireUser();
  return me.role === "admin" ? me.id : null;
}

export async function approveMonth(masterId: number, period: string): Promise<Result> {
  const me = await adminId();
  if (!me) return { ok: false, error: "Утверждает администратор" };
  const res = approvePayroll(masterId, period, me);
  if (!res.ok) return { ok: false, error: res.error };
  revalidatePath("/salary");
  return { ok: true };
}

/** Отправить мастеру расчёт в MAX, чтобы не спрашивал «сколько у меня». */
export async function sendPayrollToMaster(masterId: number, period: string): Promise<Result> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Отправляет администратор" };
  const master = sqlite.prepare("SELECT name, max_id FROM users WHERE id = ?").get(masterId) as
    | { name: string; max_id: string | null }
    | undefined;
  if (!master) return { ok: false, error: "Сотрудник не найден" };
  if (!master.max_id) return { ok: false, error: "Мастер не привязан к MAX" };
  const sum = payrollSummary(masterId, period);
  const res = await maxSend(
    master.max_id,
    null,
    `Расчёт за ${period}\nРабот: ${sum.works}\nК начислению: ${money(sum.amount)}\n\nПодробности — в CRM, раздел «Зарплата».`
  );
  return res.ok ? { ok: true } : { ok: false, error: res.error || "MAX не принял сообщение" };
}

export async function payMonth(masterId: number, period: string): Promise<Result> {
  const me = await adminId();
  if (!me) return { ok: false, error: "Выплату отмечает администратор" };
  const res = payPayroll(masterId, period, me);
  if (!res.ok) return { ok: false, error: res.error };
  revalidatePath("/salary");
  return { ok: true };
}

export async function revokeMonth(masterId: number, period: string): Promise<Result> {
  const me = await adminId();
  if (!me) return { ok: false, error: "Отменяет администратор" };
  const res = revokePayroll(masterId, period, me);
  if (!res.ok) return { ok: false, error: res.error };
  revalidatePath("/salary");
  return { ok: true };
}
