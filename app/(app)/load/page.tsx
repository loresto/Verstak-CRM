import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { addDays, isoDate, minutesOf } from "@/lib/date";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

function hhmm(m: number) {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export default async function LoadPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "master") redirect("/work");

  const s = readSettings(["work_start", "work_end", "slot_min"]);
  const start = minutesOf(`2000-01-01T${(s.work_start || "09:00").slice(0, 5)}`);
  const end = minutesOf(`2000-01-01T${(s.work_end || "20:00").slice(0, 5)}`);
  const step = 60;

  const days = Array.from({ length: 14 }, (_, i) => isoDate(addDays(new Date(), i)));
  const rows = sqlite
    .prepare(
      `SELECT date(start_at) d, start_at, duration, post FROM bookings
       WHERE date(start_at) BETWEEN ? AND ? AND status <> 'canceled'`
    )
    .all(days[0], days[days.length - 1]) as { d: string; start_at: string; duration: number; post: number }[];

  const slots: number[] = [];
  for (let m = start; m + step <= end; m += step) slots.push(m);

  // Загрузка = сколько постов занято в этот час (максимум — 2 поста).
  const load = (day: string, m: number) =>
    rows.filter((r) => r.d === day && minutesOf(r.start_at) < m + step && minutesOf(r.start_at) + r.duration > m).length;

  return (
    <div>
      <PageHeader title="Загрузка постов" subtitle="Две недели вперёд: где есть окно для срочного ремонта" />
      <Card className="overflow-auto p-4">
        <table className="w-full min-w-[760px] border-separate border-spacing-1">
          <thead>
            <tr>
              <th className="w-[92px] text-left text-[11px] font-medium text-muted">День</th>
              {slots.map((m) => (
                <th key={m} className="text-center text-[10.5px] font-medium text-muted-soft">
                  {hhmm(m).slice(0, 2)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((day) => {
              const d = new Date(`${day}T12:00`);
              const label = new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "2-digit", month: "2-digit" }).format(d);
              const total = rows.filter((r) => r.d === day).length;
              return (
                <tr key={day}>
                  <td className="whitespace-nowrap pr-2 text-[11.5px] text-muted">
                    {label}
                    {total ? <span className="ml-1 text-muted-soft">· {total}</span> : null}
                  </td>
                  {slots.map((m) => {
                    const n = load(day, m);
                    return (
                      <td
                        key={m}
                        title={`${label}, ${hhmm(m)} — занято постов: ${n}`}
                        className={cn(
                          "h-7 rounded-md border text-center text-[10px]",
                          n === 0 && "border-line bg-surface",
                          n === 1 && "border-warning-line bg-warning-soft",
                          n >= 2 && "border-danger-line bg-danger-soft"
                        )}
                      >
                        {n === 0 ? "" : n}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-[11.5px] text-muted">
          Белый — свободно, жёлтый — один пост занят, красный — оба поста заняты. Наведите на клетку, чтобы увидеть время.
        </p>
      </Card>
    </div>
  );
}
