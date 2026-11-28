"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createBackup } from "@/lib/backup";

export async function backupNow(): Promise<{ ok: boolean; name?: string; error?: string }> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Копия делается администратором" };
  const res = await createBackup("manual");
  revalidatePath("/services");
  return res;
}
