import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { sqlite } from "@/lib/db";

function cell(value: unknown) {
  const s = String(value ?? "");
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Выгрузка базы клиентов: открывается в Excel, разделитель «;». `?ids=1,2` — только выбранные. */
export async function GET(request: Request) {
  const me = await currentUser();
  if (!me) return new NextResponse("Требуется вход", { status: 401 });

  const raw = new URL(request.url).searchParams.get("ids") || "";
  const ids = raw
    .split(",")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 5000);
  const where = ids.length ? `WHERE c.id IN (${ids.map(() => "?").join(",")})` : "";

  const rows = sqlite
    .prepare(
      `SELECT c.name, c.phone, c.email, c.note, c.tags, c.favorite,
              (SELECT group_concat(v.plate, ', ') FROM vehicles v WHERE v.client_id = c.id) cars,
              (SELECT COUNT(*) FROM orders o WHERE o.client_id = c.id) orders
       FROM clients c ${where} ORDER BY c.name`
    )
    .all(...(ids as never[])) as {
    name: string;
    phone: string;
    email: string | null;
    note: string | null;
    tags: string | null;
    favorite: number;
    cars: string | null;
    orders: number;
  }[];

  const lines = [
    "Имя;Телефон;Email;Машины;Нарядов;Теги;Избранный;Заметка",
    ...rows.map((r) =>
      [r.name, r.phone, r.email, r.cars, r.orders, r.tags, r.favorite ? "да" : "", r.note]
        .map(cell)
        .join(";")
    ),
  ];

  // BOM — чтобы Excel не ломал кириллицу.
  return new NextResponse(`\uFEFF${lines.join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="clients-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
