import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Car, ClipboardList, Stethoscope } from "lucide-react";
import { getOrder } from "@/lib/queries";
import { sqlite } from "@/lib/db";
import { fmtDate } from "@/lib/date";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { DiagnosticsForm } from "@/components/orders/diagnostics-form";
import { parseMarks } from "@/lib/diagnostics";

export const dynamic = "force-dynamic";

export default async function OrderDiagnosticsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = getOrder(Number(id));
  if (!order) notFound();

  const row = sqlite
    .prepare("SELECT marks, comment, updated_at FROM diagnostics WHERE order_id = ?")
    .get(order.id) as { marks: string; comment: string | null; updated_at: string } | undefined;

  const marks = parseMarks(row?.marks);

  return (
    <div>
      <Link
        href={`/orders/${order.id}`}
        className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> К наряду
      </Link>

      <PageHeader
        title="Диагностический лист"
        subtitle={`Ходовая часть · наряд ${order.number} · ${order.client_name || "клиент"} · ${[order.make, order.model].filter(Boolean).join(" ") || "автомобиль"}`}
      >
        <Badge tone="blue" className="h-7 px-3">
          <Car className="size-3.5" /> {order.plate || "без номера"}
        </Badge>
        <Badge tone="violet" className="h-7 px-3">
          <Stethoscope className="size-3.5" /> {order.master_name || "мастер не назначен"}
        </Badge>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <ClipboardList className="size-3.5" /> {fmtDate(order.created_at)}
        </span>
        {order.mileage ? <span>пробег {order.mileage.toLocaleString("ru-RU")} км</span> : null}
        <span>
          Отмечайте с телефона: норма / внимание / замена. Администратор увидит замечания, а лист
          можно распечатать с отметками или пустым для ручки.
        </span>
      </div>

      <DiagnosticsForm
        orderId={order.id}
        initialMarks={marks}
        initialComment={row?.comment || ""}
        updatedAt={row?.updated_at || null}
      />
    </div>
  );
}
