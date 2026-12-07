"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, savedViews, sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";

/** Сохранить текущие фильтры раздела под именем: «Мои должники», «Ждут запчасти». */
export async function addSavedView(formData: FormData) {
  const user = await requireUser();
  const name = String(formData.get("name") || "").trim().slice(0, 60);
  const href = String(formData.get("href") || "").trim();
  if (!name) return;
  // Только внутренние ссылки: сохранённая выборка не должна уводить на чужой сайт.
  if (!href.startsWith("/") || href.startsWith("//")) return;

  const exists = sqlite
    .prepare("SELECT id FROM saved_views WHERE href = ? LIMIT 1")
    .get(href) as { id: number } | undefined;
  if (exists) {
    db.update(savedViews).set({ name }).where(eq(savedViews.id, exists.id)).run();
  } else {
    db.insert(savedViews).values({ name, href, createdBy: user.id }).run();
  }
  logAction(user.id, "view.save", "saved_view", exists?.id, { name, href });
  revalidatePath("/clients");
  revalidatePath("/orders");
}

/** Удалить выборку может автор или администратор. */
export async function deleteSavedView(id: number) {
  const user = await requireUser();
  const row = sqlite.prepare("SELECT created_by FROM saved_views WHERE id = ?").get(id) as
    | { created_by: number | null }
    | undefined;
  if (!row) return;
  if (user.role !== "admin" && row.created_by !== user.id) return;
  db.delete(savedViews).where(eq(savedViews.id, id)).run();
  logAction(user.id, "view.delete", "saved_view", id);
  revalidatePath("/clients");
  revalidatePath("/orders");
}
