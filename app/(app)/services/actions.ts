"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createBackup, restoreBackup } from "@/lib/backup";
import { logAction } from "@/lib/audit";

export async function backupNow(): Promise<{ ok: boolean; name?: string; error?: string }> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Копия делается администратором" };
  const res = await createBackup("manual");
  logAction(me.id, "backup.create", undefined, undefined, { name: res.name });
  revalidatePath("/services");
  return res;
}

/** Восстановление базы из выбранной копии. После него все сессии сброшены. */
export async function restoreFromBackup(
  name: string
): Promise<{ ok: boolean; safety?: string; error?: string }> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Восстанавливает администратор" };
  const res = await restoreBackup(name);
  if (res.ok) {
    try {
      logAction(null, "backup.restore", undefined, undefined, { from: name, safety: res.safety });
    } catch {
      /* журнал уже из восстановленной базы — отметка есть в настройках */
    }
  }
  return res.ok ? { ok: true, safety: res.safety } : { ok: false, error: res.error };
}
