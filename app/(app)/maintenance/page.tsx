import Link from "next/link";
import { redirect } from "next/navigation";
import { BellOff, Car, Gauge } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { maintenanceLimits, maintenanceList } from "@/lib/maintenance";
import { fmtDate } from "@/lib/date";
import { fmtPhone } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { NudgeAll, NudgeButton } from "@/components/maintenance/nudge";

export const dynamic = "force-dynamic";

export default async function MaintenancePage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "master") redirect("/work");

  const rows = maintenanceList();
  const limits = maintenanceLimits();
  const due = rows.filter((r) => r.due);
  const withMax = due.filter((r) => r.max_user_id);
  const soon = rows.filter((r) => !r.due).slice(0, 12);

  return (
    <div>
      <PageHeader
        title="ТО и напоминания"
        subtitle="Кому пора на плановое обслуживание — по пробегу и дате последнего визита"
      >
        <Badge tone="amber" className="h-7 px-3">
          <Gauge className="size-3.5" /> {limits.km.toLocaleString("ru-RU")} км / {limits.months} мес.
        </Badge>
        <Badge tone="blue" className="h-7 px-3">
          <Car className="size-3.5" /> Пора на ТО: {due.length}
        </Badge>
        <NudgeAll count={withMax.length} />
      </PageHeader>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
          <div>
            <h2 className="text-[15px] font-semibold">Пора на ТО</h2>
            <p className="text-[12px] text-muted">
              Напоминание уходит в MAX клиенту, привязанному к боту; повтор — не чаще раза в 30 дней.
            </p>
          </div>
          <span className="text-[11.5px] text-muted">С привязкой к MAX: {withMax.length}</span>
        </div>

        {due.length === 0 ? (
          <p className="p-5 text-[12.5px] text-muted">
            Пока некого напоминать: у всех машин пробег и срок в пределах нормы.
          </p>
        ) : (
          <div className="divide-y divide-line">
            {due.map((r) => (
              <div key={r.vehicle_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">
                    {[r.make, r.model].filter(Boolean).join(" ") || "Автомобиль"}{" "}
                    <span className="font-mono text-[11.5px] text-muted">{r.plate}</span>
                  </p>
                  <p className="truncate text-[11.5px] text-muted">
                    {r.client_name} · {fmtPhone(r.phone)}
                    {r.last_visit ? ` · был ${fmtDate(r.last_visit)}` : ""}
                    {r.km_since != null ? ` · +${r.km_since.toLocaleString("ru-RU")} км` : ""}
                  </p>
                </div>
                <Badge tone="amber">{r.reason}</Badge>
                {r.max_user_id ? null : (
                  <Badge tone="slate">
                    <BellOff className="size-3" /> нет MAX
                  </Badge>
                )}
                {r.last_nudge ? (
                  <span className="text-[10.5px] text-muted">напомнили {fmtDate(r.last_nudge)}</span>
                ) : null}
                <NudgeButton vehicleId={r.vehicle_id} disabled={!r.max_user_id} />
              </div>
            ))}
          </div>
        )}
      </Card>

      {soon.length > 0 ? (
        <Card className="mt-4 overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Скоро пора</h2>
            <p className="text-[12px] text-muted">Ближайшие машины по пробегу и дате визита</p>
          </div>
          <div className="divide-y divide-line">
            {soon.map((r) => (
              <div key={r.vehicle_id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1 truncate text-[12.5px]">
                  {[r.make, r.model].filter(Boolean).join(" ") || "Автомобиль"}{" "}
                  <span className="font-mono text-[11px] text-muted">{r.plate}</span>
                  <span className="text-muted"> · {r.client_name}</span>
                </span>
                <span className="text-[11px] text-muted">
                  {r.last_visit ? `был ${fmtDate(r.last_visit)}` : "визитов не было"}
                  {r.km_since != null ? ` · +${r.km_since.toLocaleString("ru-RU")} км` : ""}
                </span>
                <Link href={`/clients/${r.client_id}`} className="text-[11.5px] text-brand hover:underline">
                  Клиент
                </Link>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <p className="mt-4 text-[11.5px] text-muted">
        Порог напоминания: {limits.km.toLocaleString("ru-RU")} км или {limits.months} мес. после
        последнего закрытого наряда. Отправка — только клиентам с привязкой к MAX-боту.
      </p>
    </div>
  );
}
