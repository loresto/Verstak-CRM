import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { listOrders } from "@/lib/queries";
import { ORDER_STATUS_LIST } from "@/lib/constants";

function cell(value: unknown) {
  const s = String(value ?? "");
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Наряды за период или по фильтру — CSV для бухгалтера. */
export async function GET(request: Request) {
  const me = await currentUser();
  if (!me) return new NextResponse("Требуется вход", { status: 401 });

  const sp = new URL(request.url).searchParams;
  const date = (v: string | null) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v! : "");
  const masterRaw = sp.get("master") || "";
  const pay = sp.get("pay");
  const status = sp.get("status") || "all";

  const rows = listOrders({
    status,
    q: sp.get("q") || "",
    item: sp.get("item") || "",
    masterId: /^\d+$/.test(masterRaw) ? Number(masterRaw) : undefined,
    noMaster: masterRaw === "none",
    unpaid: pay === "debt",
    paid: pay === "paid",
    from: date(sp.get("from")),
    to: date(sp.get("to")),
    waitingParts: sp.get("parts") === "1",
    noDocs: sp.get("nodocs") === "1",
    limit: 5000,
  });

  const statusLabel = (value: string) =>
    ORDER_STATUS_LIST.find((s) => s.value === value)?.label ?? value;

  const lines = [
    "Номер;Дата;Клиент;Телефон;Авто;Госномер;Мастер;Статус;Итого;Оплачено;Долг",
    ...rows.map((o) =>
      [
        o.number,
        o.created_at,
        o.client_name,
        o.client_phone,
        [o.make, o.model].filter(Boolean).join(" "),
        o.plate,
        o.master_name,
        statusLabel(o.status),
        o.total,
        o.paid,
        Math.max(0, o.total - o.paid),
      ]
        .map(cell)
        .join(";")
    ),
  ];

  return new NextResponse(`\uFEFF${lines.join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="orders-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
