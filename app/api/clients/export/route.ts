import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { sqlite } from "@/lib/db";

function cell(value: unknown) {
  const s = String(value ?? "");
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Выгрузка базы клиентов: открывается в Excel, разделитель «;». */
export async function GET() {
  const me = await currentUser();
  if (!me) return new NextResponse("Требуется вход", { status: 401 });

  const rows = sqlite
    .prepare(
      `SELECT c.name, c.phone, c.email, c.note, c.favorite,
              (SELECT group_concat(v.plate, ', ') FROM vehicles v WHERE v.client_id = c.id) cars,
              (SELECT COUNT(*) FROM orders o WHERE o.client_id = c.id) orders
       FROM clients c ORDER BY c.name`
    )
    .all() as {
    name: string;
    phone: string;
    email: string | null;
    note: string | null;
    favorite: number;
    cars: string | null;
    orders: number;
  }[];

  const lines = [
    "Имя;Телефон;Email;Машины;Нарядов;Избранный;Заметка",
    ...rows.map((r) =>
      [r.name, r.phone, r.email, r.cars, r.orders, r.favorite ? "да" : "", r.note].map(cell).join(";")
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
