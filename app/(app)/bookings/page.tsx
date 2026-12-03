import Link from "next/link";
import { CalendarDays, Clock, Users } from "lucide-react";
import {
  listBookings,
  listClientOptions,
  listMasters,
  listServices,
} from "@/lib/queries";
import {
  addDays,
  fromIsoDate,
  isoDate,
  startOfWeek,
} from "@/lib/date";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { BookingCalendar } from "@/components/bookings/calendar";
import { BookingBoard } from "@/components/bookings/board";
import { currentUser } from "@/lib/auth";
import { postsFromSettings } from "@/lib/slots";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; view?: string; master?: string; post?: string; new?: string }>;
}) {
  const sp = await searchParams;
  const view = sp.view === "board" ? "board" : sp.view === "day" ? "day" : "week";
  const anchorDate = fromIsoDate(sp.date, new Date());
  const anchor = isoDate(anchorDate);
  const masterId = Number(sp.master) || undefined;
  const posts = postsFromSettings();
  const post = posts.includes(Number(sp.post)) ? Number(sp.post) : undefined;

  const weekStart = startOfWeek(anchorDate);
  const from =
    view === "board" ? isoDate(addDays(anchorDate, -7)) : view === "week" ? isoDate(weekStart) : anchor;
  const to =
    view === "board"
      ? isoDate(addDays(anchorDate, 30))
      : view === "week"
        ? isoDate(addDays(weekStart, 7))
        : isoDate(addDays(anchorDate, 1));

  const bookings = listBookings(`${from}T00:00`, `${to}T00:00`, masterId, post);
  const masters = listMasters().sort((a, b) =>
    a.role === b.role ? a.name.localeCompare(b.name) : a.role === "master" ? -1 : 1
  );
  const services = listServices(true);
  const clients = listClientOptions();
  const user = await currentUser();

  const busyMinutes = bookings.reduce((s, b) => s + b.duration, 0);
  const todayCount = bookings.filter(
    (b) => b.start_at.slice(0, 10) === isoDate(new Date())
  ).length;

  return (
    <div>
      <PageHeader
        title="Записи"
        subtitle={
          view === "board"
            ? "Доски записей по статусам: перетаскивайте карточки, клик — редактирование"
            : user?.role === "master"
              ? "Календарь приёма — нажмите на время, чтобы записать клиента"
              : "Календарь приёма и загрузка мастеров"
        }
      >
        <Badge tone="blue" className="h-7 px-3">
          <CalendarDays className="size-3.5" /> {bookings.length} в периоде
        </Badge>
        <Badge tone="green" className="h-7 px-3">
          <Clock className="size-3.5" /> {Math.round(busyMinutes / 60)} ч загрузки
        </Badge>
      </PageHeader>

      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {[
          { key: "week", label: "Неделя" },
          { key: "day", label: "День" },
          { key: "board", label: "Доска" },
        ].map((v) => (
          <Link
            key={v.key}
            href={`/bookings?view=${v.key}&date=${anchor}${masterId ? `&master=${masterId}` : ""}${post ? `&post=${post}` : ""}`}
            className={cn(
              "inline-flex h-8 items-center rounded-lg px-3 text-[12px] transition-colors",
              view === v.key
                ? "bg-brand text-white shadow-sm"
                : "border border-line bg-surface text-muted hover:text-ink"
            )}
          >
            {v.label}
          </Link>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link            href={`/bookings?view=${view}&date=${anchor}${post ? `&post=${post}` : ""}`}
            className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] transition-colors",
            !masterId ? "border-brand/30 bg-brand-soft font-medium text-brand" : "border-line bg-surface text-muted hover:text-ink"
          )}
        >
          <Users className="size-3.5" /> Все мастера
        </Link>
        {posts.map((p) => (
          <Link
            key={p}
            href={`/bookings?view=${view}&date=${anchor}${masterId ? `&master=${masterId}` : ""}${post === p ? "" : `&post=${p}`}`}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] transition-colors",
              post === p
                ? "border-brand/30 bg-brand-soft font-medium text-brand"
                : "border-line bg-surface text-muted hover:text-ink"
            )}
          >
            Пост {p}
          </Link>
        ))}
        {masters.map((m) => (
          <Link
            key={m.id}
            href={`/bookings?view=${view}&date=${anchor}&master=${m.id}${post ? `&post=${post}` : ""}`}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] transition-colors",
              masterId === m.id
                ? "border-brand/30 bg-brand-soft font-medium text-brand"
                : "border-line bg-surface text-muted hover:text-ink"
            )}
          >
            <span className="size-2 rounded-full" style={{ background: m.color }} />
            {m.name.split(" ")[0]}
            <span className="tabular-nums opacity-60">{m.active_orders}</span>
          </Link>
        ))}
        {todayCount > 0 ? (
          <span className="ml-auto text-[11.5px] text-muted">сегодня: {todayCount}</span>
        ) : null}
      </div>

      {view === "board" ? (
        <BookingBoard
          bookings={bookings}
          masters={masters.map((m) => ({ id: m.id, name: m.name, color: m.color }))}
          services={services}
          clients={clients}
        />
      ) : (
        <BookingCalendar
          bookings={bookings}
          masters={masters.map((m) => ({ id: m.id, name: m.name, color: m.color }))}
          services={services}
          clients={clients}
          anchor={anchor}
          view={view}
          masterId={masterId}
          post={post}
          openNew={sp.new === "1"}
        />
      )}
    </div>
  );
}
