import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CalendarDays,
  ClipboardList,
  ListChecks,
  Percent,
  Phone,
  User,
  Wallet,
  ArrowUpRight,
} from "lucide-react";
import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { listOrders } from "@/lib/queries";
import { fmtDate, fmtTime } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Stat } from "@/components/stat";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Empty } from "@/components/empty";
import { OrderStatusBadge, BookingStatusBadge } from "@/components/status";

export const dynamic = "force-dynamic";

type ProfileRow = {
  phone: string | null;
  color: string;
  pay_percent: number;
  role: "admin" | "master";
};

type CountRow = { c: number };

type PayRow = { c: number; base: number; pay: number };

type BookingToday = {
  id: number;
  start_at: string;
  duration: number;
  status: string;
  client_name: string | null;
  plate: string | null;
  service_name: string | null;
  master_name: string | null;
  master_color: string | null;
};

/** Личный кабинет: профиль, свои цифры и быстрые разделы — у мастера и админа. */
export default async function MePage() {
  const user = await currentUser();
  if (!user) redirect("/login");

  const isMaster = user.role === "master";
  const profile = sqlite
    .prepare("SELECT phone, color, pay_percent, role FROM users WHERE id = ?")
    .get(user.id) as ProfileRow | undefined;

  // Считаем одинаково со страницей «Зарплата»: % на момент отметки, иначе % мастера.
  const monthWhere = "strftime('%Y-%m', i.done_at) = strftime('%Y-%m', 'now', 'localtime')";
  const pay = sqlite
    .prepare(
      `SELECT COUNT(*) c,
              COALESCE(SUM(i.qty * i.price), 0) base,
              COALESCE(SUM(ROUND(i.qty * i.price * COALESCE(i.done_percent, u.pay_percent, 0) / 100)), 0) pay
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       LEFT JOIN users u ON u.id = o.master_id
       WHERE i.done = 1 AND i.kind = 'service' AND i.done_at IS NOT NULL AND ${monthWhere}
         ${isMaster ? "AND o.master_id = ?" : ""}`
    )
    .get(...(isMaster ? [user.id] : [])) as PayRow;

  const active = sqlite
    .prepare(
      `SELECT COUNT(*) c FROM orders
       WHERE status IN ('new','in_progress','waiting','ready')
         ${isMaster ? "AND master_id = ?" : ""}`
    )
    .get(...(isMaster ? [user.id] : [])) as CountRow;

  const bookings = sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.duration, b.status,
              c.name client_name, v.plate, s.name service_name,
              u.name master_name, u.color master_color
       FROM bookings b
       LEFT JOIN clients c ON c.id = b.client_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN users u ON u.id = b.master_id
       WHERE date(b.start_at) = date('now','localtime') AND b.status <> 'canceled'
         ${isMaster ? "AND b.master_id = ?" : ""}
       ORDER BY b.start_at LIMIT 10`
    )
    .all(...(isMaster ? [user.id] : [])) as BookingToday[];

  const orders = listOrders(
    isMaster ? { masterId: user.id, status: "active", limit: 10 } : { limit: 8 }
  );

  const firstName = user.name.split(" ")[0];
  const links = isMaster
    ? [
        { href: "/work", label: "Выполнение работ", icon: ListChecks },
        { href: "/shift", label: "Смена", icon: User },
        { href: "/bookings", label: "Записи", icon: CalendarDays },
        { href: "/settings", label: "Мой профиль", icon: Phone },
      ]
    : [
        { href: "/", label: "Обзор сервиса", icon: ClipboardList },
        { href: "/bookings", label: "Записи", icon: CalendarDays },
        { href: "/salary", label: "Зарплата", icon: Wallet },
        { href: "/settings", label: "Настройки", icon: Percent },
      ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Мой кабинет, ${firstName}`}
        subtitle={isMaster ? "Ваши наряды, записи и начисления" : "Профиль и сводка по сервису"}
      >
        <Badge tone={isMaster ? "blue" : "violet"}>
          {isMaster ? "Мастер" : "Администратор"}
        </Badge>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Stat
              label={isMaster ? "Наряды в работе" : "Активные наряды"}
              value={String(active.c)}
              hint={isMaster ? "Назначены на вас" : "Новые и в работе"}
              icon={ClipboardList}
              accent="brand"
            />
            <Stat
              label="Работ выполнено за месяц"
              value={String(pay.c)}
              hint={`На сумму ${money(pay.base)}`}
              icon={ListChecks}
              accent="info"
            />
            <Stat
              label="Начислено за месяц"
              value={money(pay.pay)}
              hint="По % от выполненных работ"
              icon={Wallet}
              accent="success"
            />
            <Stat
              label="Записи сегодня"
              value={String(bookings.length)}
              hint="Календарь приёма"
              icon={CalendarDays}
              accent={bookings.length > 0 ? "warning" : "muted"}
            />
          </div>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
              <h2 className="text-[15px] font-semibold">
                {isMaster ? "Мои наряды в работе" : "Последние наряды"}
              </h2>
              <Link
                href="/orders"
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand hover:underline"
              >
                Все наряды <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
            {orders.length === 0 ? (
              <Empty
                title={isMaster ? "Нарядов в работе нет" : "Нарядов пока нет"}
                hint="Назначенные наряды появятся в разделе «Заказ-наряды»."
              />
            ) : (
              <div className="divide-y divide-line">
                {orders.map((o) => {
                  const due = Math.max(0, o.total - o.paid);
                  return (
                    <Link
                      key={o.id}
                      href={`/orders/${o.id}`}
                      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-hover"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-medium">
                          №{o.number}
                          {o.plate ? <span className="ml-1.5 font-mono text-[12px] text-muted">{o.plate}</span> : null}
                        </p>
                        <p className="truncate text-[12px] text-muted">
                          {o.client_name || "Без клиента"}
                          {o.master_name ? ` · ${o.master_name}` : ""}
                        </p>
                      </div>
                      <div className="hidden text-right text-[12.5px] tabular-nums sm:block">
                        {money(o.total)}
                        {due > 0 ? (
                          <span className="block text-[11px] text-danger">долг {money(due)}</span>
                        ) : null}
                      </div>
                      <OrderStatusBadge status={o.status} />
                    </Link>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Avatar name={user.name} size={44} color={profile?.color} />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold">{user.name}</p>
                <p className="text-[12px] text-muted">
                  {isMaster ? "Мастер" : "Администратор"} · {user.login}
                </p>
              </div>
            </div>
            <dl className="mt-4 space-y-2.5 text-[13px]">
              {profile?.phone ? (
                <div className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-1.5 text-muted">
                    <Phone className="size-3.5" /> Телефон
                  </dt>
                  <dd>
                    <a href={`tel:+7${profile.phone}`} className="hover:text-brand">
                      {fmtPhone(profile.phone)}
                    </a>
                  </dd>
                </div>
              ) : null}
              {isMaster ? (
                <div className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-1.5 text-muted">
                    <Percent className="size-3.5" /> Мой %
                  </dt>
                  <dd className="font-medium">{profile?.pay_percent ?? 0}%</dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">Нарядов в работе</dt>
                <dd className="font-medium tabular-nums">{active.c}</dd>
              </div>
            </dl>
            <Button asChild variant="secondary" size="sm" className="mt-4 w-full">
              <Link href="/settings">Изменить профиль</Link>
            </Button>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line p-4">
              <h2 className="text-[15px] font-semibold">Записи сегодня</h2>
              <Link href="/bookings" className="text-[12.5px] font-medium text-brand hover:underline">
                Календарь
              </Link>
            </div>
            {bookings.length === 0 ? (
              <p className="px-4 py-5 text-center text-[12.5px] text-muted">
                На сегодня записей нет
              </p>
            ) : (
              <div className="divide-y divide-line">
                {bookings.map((b) => (
                  <div key={b.id} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="w-11 shrink-0 text-center">
                      <p className="text-[13.5px] font-semibold tabular-nums">{fmtTime(b.start_at)}</p>
                      <p className="text-[10.5px] text-muted">{b.duration} мин</p>
                    </div>
                    <div className="h-8 w-px bg-line" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{b.client_name || "Клиент"}</p>
                      <p className="truncate text-[11.5px] text-muted">
                        {[b.service_name, b.plate].filter(Boolean).join(" · ") || "без услуги"}
                        {isMaster ? "" : b.master_name ? ` · ${b.master_name}` : ""}
                      </p>
                    </div>
                    <div className="hidden sm:block">
                      <BookingStatusBadge status={b.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-[15px] font-semibold">Быстрые разделы</h2>
            <div className="space-y-1.5">
              {links.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="flex items-center gap-2.5 rounded-lg border border-line px-3 py-2.5 text-[13px] transition-colors hover:bg-surface-hover"
                >
                  <Icon className="size-4 text-muted" />
                  {label}
                  <ArrowUpRight className="ml-auto size-3.5 text-muted-soft" />
                </Link>
              ))}
            </div>
          </Card>

          <p className="px-1 text-[11.5px] text-muted">
            Сводка считается на момент открытия · {fmtDate(new Date().toISOString().slice(0, 10))}
          </p>
        </div>
      </div>
    </div>
  );
}