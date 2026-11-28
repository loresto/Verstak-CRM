import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";

export const runtime = "nodejs";

const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Нужно войти" }, { status: 401 });

  const { id } = await params;
  const orderId = Number(id);
  const order = sqlite.prepare("SELECT id FROM orders WHERE id = ?").get(orderId);
  if (!order) return NextResponse.json({ ok: false, error: "Наряд не найден" }, { status: 404 });

  const form = await request.formData();
  const file = form.get("file");
  const kind = String(form.get("kind") || "before") === "after" ? "after" : "before";
  if (!(file instanceof File)) {
    return NextResponse.json({ ok: false, error: "Файл не получен" }, { status: 400 });
  }
  if (!file.type.startsWith("image/")) {
    return NextResponse.json({ ok: false, error: "Можно загружать только фото" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "Фото больше 8 МБ" }, { status: 400 });
  }

  const ext = (file.type.split("/")[1] || "jpg")
    .replace("jpeg", "jpg")
    .replace(/[^a-z0-9]/gi, "")
    .slice(0, 5) || "jpg";
  const name = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  const dir = path.join(process.cwd(), "data", "uploads", "orders", String(orderId));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));

  const r = sqlite
    .prepare(
      "INSERT INTO order_photos (order_id, kind, file, mime, created_by) VALUES (?,?,?,?,?)"
    )
    .run(orderId, kind, name, file.type, user.id);

  logAction(user.id, "order.photo", "order", orderId, { kind, photo: Number(r.lastInsertRowid) });
  revalidatePath(`/orders/${orderId}`);
  return NextResponse.json({ ok: true, id: Number(r.lastInsertRowid) });
}
