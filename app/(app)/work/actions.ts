"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { markAllItemsDone, toggleItemDone } from "@/lib/work-flow";
import type { Result } from "@/app/(app)/clients/actions";

function refresh(orderId?: number) {
  revalidatePath("/work");
  revalidatePath("/orders");
  if (orderId) revalidatePath(`/orders/${orderId}`);
  revalidatePath("/");
}

export async function toggleWorkItem(itemId: number): Promise<Result> {
  const user = await requireUser();
  const res = await toggleItemDone(itemId, { id: user.id, name: user.name, role: user.role });
  if (!res.ok) return { ok: false, error: res.error || "Не получилось" };
  refresh(res.orderId);
  return { ok: true };
}

export async function markAllDone(orderId: number): Promise<Result> {
  const user = await requireUser();
  const res = await markAllItemsDone(orderId, { id: user.id, name: user.name, role: user.role });
  if (!res.ok) return { ok: false, error: res.error || "Не получилось" };
  refresh(orderId);
  return { ok: true };
}
