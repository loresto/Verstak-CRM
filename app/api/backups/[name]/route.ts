import fs from "node:fs";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { backupPath } from "@/lib/backup";
import { sqlite } from "@/lib/db";
import { todayISO } from "@/lib/date";

/** Копия базы — это все данные CRM: отдаём только администратору и только из data/backups. */
export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const me = await currentUser();
  if (!me) return new NextResponse("Требуется вход", { status: 401 });
  if (me.role !== "admin") return new NextResponse("Недостаточно прав", { status: 403 });

  const { name } = await ctx.params;
  const file = backupPath(name);
  if (!file) return new NextResponse("Копия не найдена", { status: 404 });

  const data = fs.readFileSync(file);
  // Отмечаем скачивание: «Службы» напомнят, если копию давно не уносили с этого диска.
  try {
    sqlite
      .prepare(
        "INSERT INTO settings (key, value) VALUES ('backup_download_last', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      )
      .run(todayISO());
  } catch {
    /* напоминание не должно ломать скачивание */
  }
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
