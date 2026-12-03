import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, ClipboardList, Percent } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { getOrder, listMasters, listOrders } from "@/lib/queries";
import { readSettings } from "@/lib/settings";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { WorkBoard } from "@/components/work/work-board";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function WorkPage({
  searchParams,
}: {
  searchParams: Promise<{ master?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");

  const sp = await searchParams;
  const isAdmin = user.role === "admin";
  const isMaster = user.role === "master";
  const filterMaster = isAdmin ? Number(sp.master) || undefined : isMaster ? user.id : undefined;
  const masters = listMasters();
  const settings = readSettings(["bot_token", "bot_admin_max_id", "bot_notify_admin"]);
  const maxReady = Boolean(
    (settings.bot_token || process.env.MAX_BOT_TOKEN) &&
      settings.bot_admin_max_id &&
      settings.bot_notify_admin === "1"
  );

  const rows = listOrders({ status: "active", limit: 200 });
  const allOrders = rows
    .map((o) => getOrder(o.id))
    .filter((o): o is NonNullable<typeof o> => Boolean(o));
  const orders = isMaster
    ? allOrders.filter((o) => o.master_id === user.id)
    : filterMaster
      ? allOrders.filter((o) => o.master_id === filterMaster)
      : allOrders;

  // Готовность считаем по работам: запчасти мастеру не оплачиваются, но видны отдельной строкой.
  const workItems = orders.flatMap((o) => o.items.filter((i) => i.kind === "service"));
  const partItems = orders.flatMap((o) => o.items.filter((i) => i.kind === "part"));
  const totalItems = workItems.length;
  const doneItems = workItems.filter((i) => i.done).length;
  const doneParts = partItems.filter((i) => i.done).length;
  const progress = totalItems ? Math.round((doneItems / totalItems) * 100) : 0;

  // Сводка только для админа
  const summary = masters.map((m) => {
    const list = allOrders.filter((o) => o.master_id === m.id);
    const works = list.flatMap((o) => o.items.filter((i) => i.kind === "service"));
    const total = works.length;
    const done = works.filter((i) => i.done).length;
    return {
      id: m.id,
      name: m.name,
      color: m.color,
      orders: list.length,
      total,
      done,
      percent: total ? Math.round((done / total) * 100) : 0,
    };
  });
  const masterSummary = isAdmin ? summary : [];

  return (
    <div>
      <PageHeader
        title={isAdmin ? "Контроль работ" : "Мои работы"}
        subtitle={
          isAdmin
            ? "Отметки мастеров, готовность нарядов и уведомления в MAX"
            : "Отмечайте выполненные пункты — администратор увидит прогресс сразу. План дня и статусы машин — в «Смене»"
        }
      >
        <Badge tone="blue" className="h-7 px-3">
          <ClipboardList className="size-3.5" /> {orders.length} нарядов
        </Badge>
        <Badge tone={progress === 100 ? "green" : "violet"} className="h-7 px-3">
          <Percent className="size-3.5" /> {doneItems === 0 ? "нет отметок" : `${doneItems}/${totalItems} работ`}
        </Badge>
        {partItems.length ? (
          <Badge tone={doneParts === partItems.length ? "green" : "slate"} className="h-7 px-3">
            запчасти {doneParts}/{partItems.length}
          </Badge>
        ) : null}
      </PageHeader>

      {isAdmin && !maxReady ? (
        <div className="mb-4 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-[12px] text-warning">
          Уведомления о работах в MAX не настроены. Включите их в{" "}
          <Link href="/settings?tab=ai" className="font-medium underline">
            настройках ИИ и бота
          </Link>{" "}
          и укажите MAX id администратора — его видно в{" "}
          <Link href="/bot" className="font-medium underline">
            журнале бота
          </Link>
          .
        </div>
      ) : null}

      {isAdmin && masterSummary.length > 0 ? (
        <div className="mb-4 grid gap-2 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
          {masterSummary.map((m) => (
            <Link
              key={m.id}
              href={filterMaster === m.id ? "/work" : `/work?master=${m.id}`}
              className={cn(
                "rounded-xl border bg-surface p-3.5 card-shadow transition-colors hover:border-brand/30",
                filterMaster === m.id ? "border-brand/40 bg-brand-soft/30" : "border-line"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-[12.5px] font-medium">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: m.color }} />
                  <span className="truncate">{m.name}</span>
                </span>
                <span className="text-[12px] font-semibold tabular-nums">{m.percent}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                <div
                  className={cn("h-full rounded-full", m.percent === 100 ? "bg-success-bright" : "bg-brand")}
                  style={{ width: `${m.percent}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-muted">
                {m.orders} наряд(ов) · выполнено {m.done} из {m.total} работ
              </p>
            </Link>
          ))}
        </div>
      ) : null}
      {isMaster && !isAdmin ? (
        <div className="mb-4 text-center p-4 bg-brand-soft/30 border border-brand/20 rounded-xl">
          <p className="text-[13px] text-brand">
            Вы видите только свои наряды. Администратор видит всех мастеров.<br />
            Чтобы увидеть всех мастеров, войдите под админ-аккаунтом.
          </p>
        </div>
      ) : null}{isAdmin ? (
        <div className="mb-4 flex flex-wrap gap-1.5">
          <Link
            href="/work"              className={cn(
              "inline-flex h-8 items-center rounded-lg border px-3 text-[12px] transition-colors",
              !filterMaster
                ? "border-brand/30 bg-brand-soft font-medium text-brand"
                : "border-line bg-surface text-muted hover:text-ink"
            )}
          >
            Все мастера
          </Link>
          {masters.map((m) => (
            <Link
              key={m.id}
              href={`/work?master=${m.id}`}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] transition-colors",
                filterMaster === m.id
                  ? "border-brand/30 bg-brand-soft font-medium text-brand"
                  : "border-line bg-surface text-muted hover:text-ink"
              )}
            >
              <span className="size-2 rounded-full" style={{ background: m.color }} />
              {m.name.split(" ")[0]}
            </Link>
          ))}
        </div>
      ) : null}

      <WorkBoard orders={orders} canSeeAll={isAdmin} />

      <p className="mt-5 flex items-center gap-1.5 text-[11.5px] text-muted">
        <CheckCircle2 className="size-3.5" />
        При каждой отметке администратору уходит сообщение в MAX; при 100% готовности наряд
        переходит в «Готов к выдаче».
      </p>
    </div>
  );
}
