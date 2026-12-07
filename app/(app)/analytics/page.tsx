import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarCheck,
  Clock3,
  Repeat,
  Star,
  UserRound,
  Wallet,
} from "lucide-react";
import { currentUser } from "@/lib/auth";
import { analytics, monthForecast, upcomingLoad, weekPlanFact, type Analytics } from "@/lib/analytics";
import { recentRatings } from "@/lib/queries";
import { AiForecast } from "@/components/analytics/ai-forecast";
import { ALL_FROM, PERIOD_PRESETS, resolvePeriod } from "@/lib/period";
import { fmtDate } from "@/lib/date";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Empty } from "@/components/empty";
import { cn, money } from "@/lib/utils";

export const dynamic = "force-dynamic";

function delta(cur: number, prev: number | null | undefined) {
  if (prev == null || Math.abs(prev) < 0.0001) return null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 100);
}

function Kpi({
  icon: Icon,
  label,
  value,
  current,
  prev,
  hint,
  invert,
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  /** Число для сравнения с прошлым периодом (value может быть уже отформатирован). */
  current: number;
  prev?: number | null;
  hint?: string;
  /** Для срока ремонта меньшее значение — лучше. */
  invert?: boolean;
}) {
  const change = prev == null ? null : delta(current, prev);
  const good = change !== null && (invert ? change < 0 : change > 0);
  return (
    <Card className="p-3.5">
      <div className="flex items-center gap-1.5 text-[11px] text-muted">
        <Icon className="size-3.5" /> {label}
      </div>
      <p className="mt-1 text-[20px] font-semibold leading-tight tabular-nums">{value}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {change !== null && change !== 0 ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[11.5px] font-medium tabular-nums",
              good ? "text-success" : "text-danger"
            )}
          >
            {change > 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
            {change > 0 ? "+" : ""}
            {change}%
          </span>
        ) : null}
        {hint ? <span className="text-[10.5px] text-muted-soft">{hint}</span> : null}
      </div>
    </Card>
  );
}

function DeltaNum({ cur, prev, invert }: { cur: number; prev?: number | null; invert?: boolean }) {
  const change = prev == null ? null : delta(cur, prev);
  if (change === null || change === 0) return null;
  const good = invert ? change < 0 : change > 0;
  return (
    <span
      className={cn(
        "ml-1 inline-flex items-center text-[11px] font-medium tabular-nums",
        good ? "text-success" : "text-danger"
      )}
    >
      {change > 0 ? "↑" : "↓"}
      {Math.abs(change)}%
    </span>
  );
}

function Bars({ data }: { data: Analytics["series"] }) {
  const max = Math.max(1, ...data.map((d) => d.total));
  return (
    <div className="flex items-end gap-[3px] overflow-x-auto px-3 pb-2 pt-4">
      {data.map((d, i) => (
        <div
          key={`${d.label}-${i}`}
          className="flex min-w-[10px] flex-1 flex-col items-center gap-1"
          title={`${d.label}: ${money(d.total)} · нарядов ${d.orders}`}
        >
          <div className="flex h-24 w-full items-end">
            <div
              className="w-full rounded-t bg-brand"
              style={{
                height: `${Math.max(3, Math.round((d.total / max) * 100))}%`,
                opacity: 0.35 + 0.65 * (d.total / max),
              }}
            />
          </div>
          <span className="whitespace-nowrap text-[9px] text-muted-soft">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

function Bar({
  label,
  value,
  total,
  tone = "bg-brand",
}: {
  label: string;
  value: number;
  total: number;
  tone?: string;
}) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className="text-muted">{label}</span>
        <span className="tabular-nums">
          {money(value)} <span className="text-muted-soft">· {pct}%</span>
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-muted">
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}

function hoursLabel(hours: number | null) {
  if (hours == null) return "—";
  if (hours >= 48) return `${(hours / 24).toFixed(1)} дн`;
  return `${Math.round(hours)} ч`;
}

const chipBase = "inline-flex h-8 items-center rounded-lg border px-3 text-[12.5px] transition-colors";

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; from?: string; to?: string }>;
}) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "master") redirect("/work");

  const p = resolvePeriod(await searchParams);
  const a = analytics(p.from, p.to);
  const prev = p.prevFrom && p.prevTo ? analytics(p.prevFrom, p.prevTo) : null;
  const hasCompare = prev !== null;
  const ratings = recentRatings(8);
  const f = monthForecast();
  const up = upcomingLoad();
  const w = weekPlanFact();

  const methodTotal = a.revenue.total;
  const methods = [
    { label: "Наличные", value: a.revenue.cash, tone: "bg-success-bright" },
    { label: "Карта", value: a.revenue.card, tone: "bg-info-bright" },
    { label: "Перевод", value: a.revenue.transfer, tone: "bg-accent" },
  ];

  return (
    <div>
      <PageHeader
        title="Аналитика"
        subtitle="Деньги, наряды, клиенты и загрузка — за выбранный период, со сравнением с прошлым"
      >
        <Badge tone="green" className="h-7 px-3">
          <BarChart3 className="size-3.5" /> {money(a.revenue.total)}
        </Badge>
      </PageHeader>

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {PERIOD_PRESETS.map((x) => (
            <Link
              key={x.value}
              href={`/analytics?preset=${x.value}`}
              className={cn(
                chipBase,
                p.preset === x.value
                  ? "border-brand-soft-hover bg-brand-soft text-brand"
                  : "border-line bg-surface text-muted hover:text-ink"
              )}
            >
              {x.label}
            </Link>
          ))}
        </div>
        <form action="/analytics" className="mt-3 flex flex-wrap items-end gap-2">
          <div>
            <Label htmlFor="from">С</Label>
            <Input
              id="from"
              name="from"
              type="date"
              defaultValue={p.from === ALL_FROM ? "" : p.from}
              className="h-9 w-[148px]"
            />
          </div>
          <div>
            <Label htmlFor="to">По</Label>
            <Input id="to" name="to" type="date" defaultValue={p.to} className="h-9 w-[148px]" />
          </div>
          <Button size="sm" variant="secondary" type="submit">
            Показать
          </Button>
          <p className="w-full text-[11.5px] text-muted sm:ml-auto sm:w-auto">
            {p.label}
            {p.compareLabel ? ` · сравнение с ${p.compareLabel}` : ""}
          </p>
        </form>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          icon={Wallet}
          label="Выручка"
          value={money(a.revenue.total)}
          current={a.revenue.total}
          prev={prev ? prev.revenue.total : null}
          hint={hasCompare ? `${a.revenue.count} платежей` : "поступления за период"}
        />
        <Kpi
          icon={BarChart3}
          label="Средний чек"
          value={money(a.orders.avgCheck)}
          current={a.orders.avgCheck}
          prev={prev ? prev.orders.avgCheck : null}
          hint="закрытый наряд"
        />
        <Kpi
          icon={CalendarCheck}
          label="Закрыто нарядов"
          value={String(a.orders.closed)}
          current={a.orders.closed}
          prev={prev ? prev.orders.closed : null}
          hint={`создано ${a.orders.created}`}
        />
        <Kpi
          icon={UserRound}
          label="Новые клиенты"
          value={String(a.clients.newCount)}
          current={a.clients.newCount}
          prev={prev ? prev.clients.newCount : null}
          hint={`повторных ${a.clients.repeat}`}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          icon={CalendarCheck}
          label="Записи"
          value={String(a.bookings.total)}
          current={a.bookings.total}
          prev={prev ? prev.bookings.total : null}
          hint={`конверсия ${a.bookings.conversion}%`}
        />
        <Kpi
          icon={Repeat}
          label="Конверсия записей"
          value={`${a.bookings.conversion}%`}
          current={a.bookings.conversion}
          prev={prev ? prev.bookings.conversion : null}
          hint={`${a.bookings.converted} из ${a.bookings.total}`}
        />
        <Kpi
          icon={Clock3}
          label="Срок ремонта"
          value={hoursLabel(a.orders.avgHours)}
          current={a.orders.avgHours ?? 0}
          prev={prev?.orders.avgHours ?? null}
          hint="от приёма до выдачи"
          invert
        />
        <Kpi
          icon={Wallet}
          label="Долг клиентов"
          value={money(a.debt)}
          current={a.debt}
          hint="на сегодня"
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
            <div>
              <h2 className="text-[15px] font-semibold">Прогноз месяца</h2>
              <p className="text-[12px] text-muted">
                По темпу поступлений: факт делится на прошедшие дни месяца
              </p>
            </div>
            <Badge tone={f.goal && f.projected >= f.goal ? "green" : "slate"}>
              {f.goal ? `${Math.round((f.earned / f.goal) * 100)}% цели` : "цель не задана"}
            </Badge>
          </div>
          <div className="grid grid-cols-2 divide-x divide-y divide-line sm:grid-cols-4 sm:divide-y-0">
            {[
              {
                label: "Факт месяца",
                value: money(f.earned),
                hint: `${f.daysPassed} из ${f.daysInMonth} дней`,
              },
              { label: "Темп", value: money(f.perDay), hint: "в день" },
              { label: "Прогноз", value: money(f.projected), hint: "к концу месяца" },
              {
                label: f.goal ? (f.planGap > 0 ? "Не хватит" : "Сверх цели") : "Дней впереди",
                value: f.goal
                  ? money(f.planGap > 0 ? f.planGap : f.projected - f.goal)
                  : String(f.daysLeft),
                hint: f.goal
                  ? f.planGap > 0
                    ? `нужно ${money(f.neededPerDay)}/день`
                    : "план выполняется"
                  : "до конца месяца",
              },
            ].map((x) => (
              <div key={x.label} className="p-4">
                <p className="text-[10.5px] uppercase tracking-wide text-muted">{x.label}</p>
                <p className="mt-1 text-[17px] font-semibold tabular-nums">{x.value}</p>
                <p className="text-[11px] text-muted-soft">{x.hint}</p>
              </div>
            ))}
          </div>
          {f.goal > 0 ? (
            <div className="border-t border-line p-4">
              <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-brand"
                  style={{ width: `${Math.min(100, Math.round((f.earned / f.goal) * 100))}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11.5px] text-muted">
                Цель {money(f.goal)} · осталось {money(Math.max(0, f.goal - f.earned))} за{" "}
                {f.daysLeft} дн.
              </p>
            </div>
          ) : null}
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Уже в календаре</h2>
            <p className="text-[12px] text-muted">
              Записи и их сумма по прайсу — выручка, которая уже почти пришла
            </p>
          </div>
          <div className="divide-y divide-line">
            <div className="flex items-center justify-between gap-2 p-4">
              <div>
                <p className="text-[12.5px] font-medium">Завтра</p>
                <p className="text-[11.5px] text-muted">{up.tomorrowCount} записей</p>
              </div>
              <p className="text-[16px] font-semibold tabular-nums">{money(up.tomorrowValue)}</p>
            </div>
            <div className="flex items-center justify-between gap-2 p-4">
              <div>
                <p className="text-[12.5px] font-medium">7 дней</p>
                <p className="text-[11.5px] text-muted">{up.weekCount} записей</p>
              </div>
              <p className="text-[16px] font-semibold tabular-nums">{money(up.weekValue)}</p>
            </div>
          </div>
          <p className="border-t border-line p-4 text-[11.5px] text-muted">
            Если завтра пусто — это лучший день для рассылки по клиентам, кому пора на ТО.
          </p>
        </Card>
      </div>

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line p-4">
          <div>
            <h2 className="text-[15px] font-semibold">План-факт записи на неделю</h2>
            <p className="text-[12px] text-muted">
              {fmtDate(w.from)} — {fmtDate(w.to)} · {w.posts} поста · окно {w.slotMin} мин
            </p>
          </div>
          <Badge tone={w.loadPct >= 70 ? "green" : w.loadPct >= 40 ? "amber" : "slate"}>
            загрузка {w.loadPct}%
          </Badge>
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-line sm:grid-cols-4 sm:divide-y-0">
          {[
            { label: "Окон было", value: String(w.capacity), hint: "план недели" },
            { label: "Заняли", value: String(w.occupied), hint: `из ${w.capacity}` },
            { label: "Отменили", value: String(w.canceled), hint: "записи" },
            { label: "Не пришли", value: String(w.noShow), hint: "неявки" },
          ].map((x) => (
            <div key={x.label} className="p-4">
              <p className="text-[10.5px] uppercase tracking-wide text-muted">{x.label}</p>
              <p className="mt-1 text-[17px] font-semibold tabular-nums">{x.value}</p>
              <p className="text-[11px] text-muted-soft">{x.hint}</p>
            </div>
          ))}
        </div>
        <div className="divide-y divide-line">
          {w.days.map((d) => (
            <div key={d.date} className={cn("px-4 py-3", d.isToday && "bg-brand-soft/30")}>
              <div className="flex items-center gap-2 text-[12.5px]">
                <span className="w-16 shrink-0 text-muted">{d.label}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      d.loadPct >= 70 ? "bg-brand" : d.loadPct >= 40 ? "bg-warning" : "bg-danger"
                    )}
                    style={{ width: `${Math.min(100, d.loadPct)}%` }}
                  />
                </div>
                <span className="w-14 shrink-0 text-right tabular-nums">
                  {d.occupied}/{d.capacity}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-16 text-[11px] text-muted">
                <span>{d.bookings} записей</span>
                {d.canceled ? <span className="text-warning">{d.canceled} отмен</span> : null}
                {d.noShow ? <span className="text-danger">{d.noShow} не пришли</span> : null}
                <span>{d.underload > 0 ? `свободно ${d.underloadHours} ч` : "полная загрузка"}</span>
                {d.isToday ? <span className="font-medium text-brand">сегодня</span> : null}
              </div>
            </div>
          ))}
        </div>
        <p className="border-t border-line p-4 text-[11.5px] text-muted">
          Окна — по {w.slotMin} минут на каждом посту в часы работы. Будущие дни показывают план:
          свободные окна ещё можно занять.
        </p>
      </Card>

      <AiForecast from={p.from} to={p.to} />

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Поступления</h2>
            <p className="text-[12px] text-muted">
              {a.series.length > 1 ? "Выручка по дням и неделям периода" : "Выручка за период"}
            </p>
          </div>
          {a.series.length ? (
            <Bars data={a.series} />
          ) : (
            <Empty title="Поступлений не было" hint="Измените период или примите оплату в кассе." />
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Способы оплаты</h2>
            <p className="text-[12px] text-muted">И структура выручки по закрытым нарядам</p>
          </div>
          <div className="space-y-3 p-4">
            {methods.some((m) => m.value > 0) ? (
              methods.map((m) => (
                <Bar key={m.label} label={m.label} value={m.value} total={methodTotal} tone={m.tone} />
              ))
            ) : (
              <p className="text-[12px] text-muted">
                Разбивка по способам появится после первых платежей в кассе.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3 border-t border-line pt-3">
              <div>
                <p className="text-[11px] text-muted">Работы</p>
                <p className="text-[14px] font-semibold tabular-nums">{money(a.works.revenue)}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted">Запчасти</p>
                <p className="text-[14px] font-semibold tabular-nums">{money(a.parts.revenue)}</p>
              </div>
            </div>
            <p className="text-[11px] text-muted-soft">
              Себестоимость запчастей {money(a.parts.cost)} · по закрытым нарядам периода
            </p>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Мастера</h2>
            <p className="text-[12px] text-muted">Закрытые наряды, чек и оплаты за период</p>
          </div>
          <Table>
            <THead>
              <tr>
                <th>Мастер</th>
                <th className="text-right">Нарядов</th>
                <th className="text-right">Средний чек</th>
                <th className="text-right">Оплачено</th>
              </tr>
            </THead>
            <TBody>
              {a.masters.map((m) => {
                const before = prev?.masters.find((x) => x.id === m.id);
                return (
                  <Row key={m.id}>
                    <td className="text-[12.5px] font-medium">{m.name}</td>
                    <td className="text-right tabular-nums">
                      {m.closed}
                      <DeltaNum cur={m.closed} prev={before?.closed} />
                    </td>
                    <td className="text-right tabular-nums">{money(m.avg)}</td>
                    <td className="text-right tabular-nums">
                      {money(m.revenue)}
                      <DeltaNum cur={m.revenue} prev={before?.revenue} />
                    </td>
                  </Row>
                );
              })}
              {a.masters.length === 0 ? (
                <Row>
                  <td colSpan={4} className="py-6 text-center text-[12.5px] text-muted">
                    Активных мастеров нет
                  </td>
                </Row>
              ) : null}
            </TBody>
          </Table>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Отказы от допработ</h2>
            <p className="text-[12px] text-muted">
              Согласовано {a.approvals.approved} на {money(a.approvals.approvedSum)} · отказано{" "}
              {a.approvals.declined} на {money(a.approvals.declinedSum)} · ждут решения{" "}
              {a.approvals.undecided}
            </p>
          </div>
          {a.approvals.topDeclined.length === 0 ? (
            <Empty title="Отказов нет" hint="Клиенты пока соглашаются со всеми допработами." />
          ) : (
            <Table>
              <THead>
                <tr>
                  <th>Работа</th>
                  <th className="text-right">Отказов</th>
                  <th className="text-right">Сумма</th>
                </tr>
              </THead>
              <TBody>
                {a.approvals.topDeclined.map((d) => (
                  <Row key={d.name}>
                    <td className="text-[12.5px]">{d.name}</td>
                    <td className="text-right tabular-nums">{d.count}</td>
                    <td className="text-right tabular-nums text-muted">{money(d.sum)}</td>
                  </Row>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Что ремонтируем чаще</h2>
            <p className="text-[12px] text-muted">Работы по числу нарядов и средняя цена</p>
          </div>
          {a.topWorks.length === 0 ? (
            <Empty title="Пока нет работ" hint="Данные появятся после первых нарядов." />
          ) : (
            <div className="divide-y divide-line">
              {a.topWorks.map((w) => (
                <div key={w.name} className="flex items-center gap-2 px-4 py-2 text-[12.5px]">
                  <span className="min-w-0 flex-1 truncate">{w.name}</span>
                  <span className="tabular-nums text-muted">{w.uses}×</span>
                  <span className="w-20 text-right tabular-nums">{money(w.avg)}</span>
                </div>
              ))}
            </div>
          )}
          {a.topParts.length ? (
            <div className="border-t border-line">
              <p className="px-4 pb-1 pt-2.5 text-[11.5px] font-medium text-muted">
                Запчасти по выручке
              </p>
              {a.topParts.map((p) => (
                <div key={p.name} className="flex items-center gap-2 px-4 py-1.5 text-[12.5px]">
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="text-[11px] text-muted">{p.uses}×</span>
                  <span className="w-20 text-right tabular-nums">{money(p.revenue)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Модели</h2>
            <p className="text-[12px] text-muted">Наряды и средний чек по модели</p>
          </div>
          {a.topModels.length === 0 ? (
            <Empty title="Нет данных" hint="Модели появятся, когда в нарядах будут автомобили." />
          ) : (
            <div className="divide-y divide-line">
              {a.topModels.map((m) => (
                <div key={m.model} className="flex items-center gap-2 px-4 py-2 text-[12.5px]">
                  <span className="min-w-0 flex-1 truncate">{m.model}</span>
                  <span className="tabular-nums text-muted">{m.orders} нар.</span>
                  <span className="w-20 text-right tabular-nums">{money(m.avg)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Клиенты</h2>
            <p className="text-[12px] text-muted">
              Повторные {a.clients.repeatShare}% ({a.clients.repeat}) · LTV {money(a.clients.ltv)}
            </p>
          </div>
          <div className="divide-y divide-line">
            {a.topClients.map((c) => (
              <div key={c.name} className="flex items-center gap-2 px-4 py-2 text-[12.5px]">
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="text-[11px] text-muted">{c.orders} опл.</span>
                <span className="w-20 text-right tabular-nums">{money(c.sum)}</span>
              </div>
            ))}
            {a.topClients.length === 0 ? (
              <p className="px-4 py-6 text-[12px] text-muted">За период оплат не было.</p>
            ) : null}
          </div>
          <div className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-[12px]">
            <Star className="size-3.5 text-warning" />
            <span className="text-muted">Оценки клиентов</span>
            <span className="ml-auto font-medium tabular-nums">
              {a.ratings.count ? `${a.ratings.avg} / 5` : "—"}
            </span>
            <span className="text-[11px] text-muted-soft">{a.ratings.count} шт.</span>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Записи по источникам</h2>
            <p className="text-[12px] text-muted">Откуда приходят клиенты</p>
          </div>
          <div className="space-y-3 p-4">
            {a.bookings.bySource.length === 0 ? (
              <p className="text-[12px] text-muted">Записей за период не было.</p>
            ) : (
              a.bookings.bySource.map((s) => (
                <Bar key={s.source} label={s.label} value={s.count} total={a.bookings.total} />
              ))
            )}
            <p className="text-[11px] text-muted-soft">
              Без наряда: {Math.max(0, a.bookings.total - a.bookings.converted)} из {a.bookings.total}
            </p>
          </div>
        </Card>

        <Card className="overflow-hidden lg:col-span-2">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Гарантия</h2>
            <p className="text-[12px] text-muted">Повторные ремонты за счёт сервиса за период</p>
          </div>
          <div className="grid grid-cols-3 divide-x divide-line border-b border-line text-center">
            <div className="p-3">
              <p className="text-[18px] font-semibold tabular-nums">{a.warranty.orders}</p>
              <p className="text-[11px] text-muted">нарядов</p>
            </div>
            <div className="p-3">
              <p className="text-[18px] font-semibold tabular-nums">{a.warranty.works}</p>
              <p className="text-[11px] text-muted">работ</p>
            </div>
            <div className="p-3">
              <p className="text-[18px] font-semibold tabular-nums">{money(a.warranty.cost)}</p>
              <p className="text-[11px] text-muted">себестоимость</p>
            </div>
          </div>
          {a.warranty.top.length ? (
            <div className="divide-y divide-line">
              {a.warranty.top.map((w) => (
                <div key={w.name} className="flex items-center gap-3 px-4 py-2 text-[12.5px]">
                  <span className="min-w-0 flex-1 truncate">{w.name}</span>
                  <span className="tabular-nums text-muted">{w.count}×</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="p-4 text-[12px] text-muted">Гарантийных случаев нет — хороший знак.</p>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Когда приезжают</h2>
            <p className="text-[12px] text-muted">
              {a.load.busiestDay
                ? `Самый занятый день — ${a.load.busiestDay}`
                : "Записей за период не было"}
              {a.load.busiestHour != null ? `, пик в ${a.load.busiestHour}:00` : ""}
            </p>
          </div>
          <div className="space-y-2 p-4">
            {a.load.byWeekday.map((d) => {
              const max = Math.max(1, ...a.load.byWeekday.map((x) => x.bookings));
              return (
                <div key={d.day} className="flex items-center gap-2 text-[12px]">
                  <span className="w-8 text-muted">{d.label}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${Math.round((d.bookings / max) * 100)}%` }}
                    />
                  </div>
                  <span className="w-6 text-right tabular-nums">{d.bookings}</span>
                </div>
              );
            })}
            <p className="border-t border-line pt-2 text-[11.5px] text-muted">
              {a.load.byHour.length
                ? `По часам: ${a.load.byHour.map((h) => `${h.hour}:00 — ${h.count}`).join(" · ")}`
                : "Записей по часам нет."}
            </p>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">Долг по срокам</h2>
            <p className="text-[12px] text-muted">
              Всего {money(a.debt)} · старые долги возвращаются хуже
            </p>
          </div>
          <div className="divide-y divide-line">
            {a.debtAging.map((d) => (
              <div
                key={d.label}
                className="flex items-center justify-between gap-2 px-4 py-2.5 text-[12.5px]"
              >
                <span className="text-muted">{d.label}</span>
                <span className="tabular-nums">{money(d.amount)}</span>
                <span className="w-8 text-right text-[11px] text-muted-soft">{d.count}</span>
              </div>
            ))}
          </div>
          <p className="border-t border-line p-4 text-[11.5px] text-muted">
            Напоминание в MAX уходит автоматически, но по старшим срокам лучше звонить.
          </p>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <h2 className="text-[15px] font-semibold">База клиентов</h2>
            <p className="text-[12px] text-muted">По давности последнего визита</p>
          </div>
          <div className="divide-y divide-line">
            {[
              { label: "Активны, до 90 дней", value: a.clientBase.active90, tone: "text-success" },
              { label: "91–180 дней", value: a.clientBase.days91to180, tone: "text-ink" },
              { label: "181–365 дней", value: a.clientBase.days181to365, tone: "text-warning" },
              { label: "Больше года", value: a.clientBase.older365, tone: "text-danger" },
              { label: "Без визитов", value: a.clientBase.never, tone: "text-muted" },
            ].map((r) => (
              <div
                key={r.label}
                className="flex items-center justify-between gap-2 px-4 py-2.5 text-[12.5px]"
              >
                <span className="text-muted">{r.label}</span>
                <span className={cn("font-medium tabular-nums", r.tone)}>{r.value}</span>
              </div>
            ))}
          </div>
          <p className="border-t border-line p-4 text-[11.5px] text-muted">
            Сегменты «Были один раз» и «Крупный чек» — в разделе «Рассылка».
          </p>
        </Card>
      </div>

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
              <Star className="size-4 text-warning" /> Оценки клиентов
            </h2>
            <p className="text-[12px] text-muted">
              Последние ответы после выдачи: 1–3 — повод позвонить, 4–5 — просьба об отзыве
            </p>
          </div>
          <Badge tone={a.ratings.count ? "green" : "slate"}>
            {a.ratings.count ? `${a.ratings.avg} из 5 · ${a.ratings.count}` : "пока нет оценок"}
          </Badge>
        </div>
        {ratings.length === 0 ? (
          <p className="p-4 text-[12px] text-muted">
            Оценок пока нет — бот спросит клиента после закрытия наряда, если в MAX включена просьба
            об оценке.
          </p>
        ) : (
          <div className="divide-y divide-line">
            {ratings.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-[12.5px]">
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-lg text-[12px] font-semibold tabular-nums",
                    r.score <= 3 ? "bg-danger-soft text-danger" : "bg-success-soft text-success"
                  )}
                >
                  {r.score}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {r.client_id ? (
                    <Link href={`/clients/${r.client_id}`} className="font-medium hover:text-brand">
                      {r.client_name || "Клиент"}
                    </Link>
                  ) : (
                    r.client_name || "Клиент"
                  )}
                  {r.master_name ? <span className="text-muted"> · {r.master_name}</span> : null}
                  {r.score <= 3 ? (
                    <span className="ml-1.5 text-[11.5px] text-danger">позвонить</span>
                  ) : null}
                </span>
                {r.order_id ? (
                  <Link
                    href={`/orders/${r.order_id}`}
                    className="font-mono text-[11.5px] text-muted hover:text-brand"
                  >
                    № {r.order_number}
                  </Link>
                ) : null}
                <span className="w-20 text-right text-[11.5px] text-muted">
                  {r.answered_at ? fmtDate(r.answered_at) : "—"}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <p className="mt-4 text-[11.5px] text-muted">
        Выручка — фактические поступления в кассе; средний чек, работы и запчасти — по закрытым
        нарядам периода. LTV и доля повторных считаются по всей базе. «Долг клиентов» — на сегодня.
      </p>
    </div>
  );
}
