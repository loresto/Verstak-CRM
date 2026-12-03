import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new NextResponse("Нужно войти", { status: 401 });

  const { id } = await params;
  const row = sqlite
    .prepare("SELECT order_id, file, mime FROM order_photos WHERE id = ?")
    .get(Number(id)) as { order_id: number; file: string; mime: string } | undefined;
  if (!row) return new NextResponse("Не найдено", { status: 404 });

  const full = path.join(
    process.cwd(),
    "data",
    "uploads",
    "orders",
    String(row.order_id),
    path.basename(row.file)
  );
  // Отдаём только растровые форматы и не даём браузеру угадывать тип.
  const SAFE = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
  const mime = SAFE.has(row.mime) ? row.mime : "";
  if (!mime) return new NextResponse("Неподдерживаемый формат", { status: 415 });
  try {
    const buf = await fs.readFile(full);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `inline; filename="photo-${Number(id)}.${mime.split("/")[1]}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=120",
      },
    });
  } catch {
    return new NextResponse("Файл не найден", { status: 404 });
  }
}
