"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, notes, sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";

/** Новая заметка смены. Автор — текущий сотрудник. */
export async function addNote(formData: FormData) {
  const user = await requireUser();
  const text = String(formData.get("text") || "").trim().slice(0, 2000);
  if (!text) return;
  const pinned = formData.get("pinned") ? 1 : 0;
  const row = db.insert(notes).values({ text, pinned, createdBy: user.id }).returning({ id: notes.id }).get();
  logAction(user.id, "note.create", "note", row.id);
  revalidatePath("/notes");
  revalidatePath("/");
}

/** Закрепить или открепить: закреплённые видны первыми. */
export async function toggleNotePin(id: number) {
  await requireUser();
  const row = sqlite.prepare("SELECT pinned FROM notes WHERE id = ?").get(id) as { pinned: number } | undefined;
  if (!row) return;
  db.update(notes).set({ pinned: row.pinned ? 0 : 1 }).where(eq(notes.id, id)).run();
  revalidatePath("/notes");
}

/** Удалить может автор или администратор. */
export async function deleteNote(id: number) {
  const user = await requireUser();
  const row = sqlite.prepare("SELECT created_by FROM notes WHERE id = ?").get(id) as
    | { created_by: number | null }
    | undefined;
  if (!row) return;
  if (user.role !== "admin" && row.created_by !== user.id) return;
  db.delete(notes).where(eq(notes.id, id)).run();
  logAction(user.id, "note.delete", "note", id);
  revalidatePath("/notes");
  revalidatePath("/");
}
