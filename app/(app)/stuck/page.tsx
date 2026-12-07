import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock, ChevronRight } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { stuckOrders } from "@/lib/queries";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/empty";
import { OrderStatusBadge } from "@/components/status";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

const HINT =
  "Здесь наряды, по которым давно не было действий: не начатые, застрявшие в работе, ждущие запчасть или готовые к выдаче.";

export default async function StuckPage() {
  const me = await currentUser();
  if (!me) redirect("/login");

  const all = stuckOrders(100);
  const rows = me.role === "master" ? all.filter((o) => o.master_name === me.name) : all;

  return (
    <div>
      <PageHeader title="Требуют внимания" subtitle={HINT}>
        <span className="flex items-center gap-1.5 text-[11.5px] text-muted">
          <Clock className="size-3.5" /> {rows.length} нарядов
        </span>
      </PageHeader>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <Empty title="Всё под контролем" hint="Нарядов без движения нет — можно заниматься текущей работой." />
        ) : (
          <div className="divide-y divide-line">
            {rows.map((o) => (
              <Link
                key={o.id}
                href={`/orders/${o.id}`}
                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-hover sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[12px] text-muted">{o.number}</span>
                    <OrderStatusBadge status={o.status} />
                    <Badge tone={o.idle_days >= 7 ? "red" : "amber"}>
                      {o.idle_days} дн. без движения
                    </Badge>
                  </div>
                  <p className="mt-1 truncate text-[13.5px] font-medium">
                    {o.client_name || "—"}
                    {o.plate ? <span className="font-mono text-[12px] text-muted"> · {o.plate}</span> : null}
                  </p>
                  <p className="truncate text-[11.5px] text-muted">
                    {o.reason}
                    {o.master_name ? ` · мастер ${o.master_name}` : " · мастер не назначен"}
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted" />
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
