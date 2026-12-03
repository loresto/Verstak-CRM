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

/** Тип файла определяется по сигнатуре, а не по заголовку от клиента. */
function imageSignature(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: "image/png", ext: "png" };
  }
  if (
    buf.length > 12 &&
    buf.subarray(0, 4).toString() === "RIFF" &&
    buf.subarray(8, 12).toString() === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  if (buf.length > 6 && buf.subarray(0, 4).toString() === "GIF8") {
    return { mime: "image/gif", ext: "gif" };
  }
  return null;
}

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
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "Фото больше 8 МБ" }, { status: 400 });
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const image = imageSignature(buf);
  if (!image) {
    return NextResponse.json(
      { ok: false, error: "Поддерживаются только JPEG, PNG, WebP и GIF" },
      { status: 400 }
    );
  }

  const name = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${image.ext}`;
  const dir = path.join(process.cwd(), "data", "uploads", "orders", String(orderId));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), buf);

  const r = sqlite
    .prepare(
      "INSERT INTO order_photos (order_id, kind, file, mime, created_by) VALUES (?,?,?,?,?)"
    )
    .run(orderId, kind, name, image.mime, user.id);

  logAction(user.id, "order.photo", "order", orderId, { kind, photo: Number(r.lastInsertRowid) });
  revalidatePath(`/orders/${orderId}`);
  return NextResponse.json({ ok: true, id: Number(r.lastInsertRowid) });
}
