import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Car, FileText, Phone, Wrench } from "lucide-react";
import { cabinetByToken } from "@/lib/cabinet";
import { readSettings } from "@/lib/settings";
import { BOOKING_STATUSES, ORDER_STATUSES } from "@/lib/constants";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CancelBookingButton } from "@/components/my/cancel-booking";

export const dynamic = "force-dynamic";

/** Короткие названия документов для списка в кабинете. */
const DOC_SHORT: Record<string, string> = {
  act: "Акт выполненных работ",
  invoice: "Счёт на оплату",
  contract: "Договор-заказ",
  upd: "УПД",
  warranty: "Гарантийный талон",
  defect: "Дефектная ведомость",
  receipt: "Товарный чек",
};

export const metadata: Metadata = {
  title: "Личный кабинет",
  robots: { index: false, follow: false },
};

export default async function CabinetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = cabinetByToken(token);
  if (!data) notFound();

  const s = readSettings(["org_name", "org_phone", "org_address", "org_city"]);
  const { client, cars, bookings, orders, docs, debt, paidTotal } = data;
  const now = new Date().toISOString().slice(0, 16).replace("T", " ");
  const upcoming = bookings
    .filter((b) => b.start_at >= now && b.status !== "canceled")
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  const firstName = client.name.split(" ")[0];

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-4">
          <span className="grid size-10 place-items-center rounded-xl bg-brand text-white">
            <Wrench className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold tracking-tight">{s.org_name}</p>
            <p className="text-[12px] text-muted">Личный кабинет</p>
          </div>
          {s.org_phone ? (
            <a
              href={`tel:${s.org_phone.replace(/[^\d+]/g, "")}`}
              className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[12px] text-muted transition-colors hover:bg-surface-hover hover:text-ink"
            >
              <Phone className="size-3.5" />
              {fmtPhone(s.org_phone)}
            </a>
          ) : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6">
        <div>
          <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.03em]">
            Здравствуйте, {firstName}
          </h1>
          <p className="mt-1 text-[12.5px] text-muted">
            {fmtPhone(client.phone)}
            {client.discount_pct > 0 ? ` · скидка ${client.discount_pct}%` : ""}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[
            { label: "Оплачено", value: money(paidTotal) },
            {
              label: "Скидка",
              value: client.discount_pct > 0 ? `${client.discount_pct}%` : "нет",
            },
            { label: "Записей впереди", value: String(upcoming.length) },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-line bg-surface px-3 py-2.5 card-shadow">
              <p className="text-[11px] text-muted">{s.label}</p>
              <p className="mt-0.5 truncate text-[14px] font-semibold tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>

        {debt > 0 ? (
          <p className="rounded-xl border border-warning-line bg-warning-soft px-3 py-2.5 text-[12.5px] text-warning">
            К оплате по закрытым и текущим нарядам: <b>{money(debt)}</b>. Оплатить можно на месте.
          </p>
        ) : orders.length > 0 ? (
          <p className="rounded-xl border border-success-line bg-success-soft px-3 py-2.5 text-[12.5px] text-success">
            Задолженности нет — спасибо, что выбираете нас.
          </p>
        ) : null}

        <section className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <CalendarDays className="size-4 text-muted" /> Ближайшие записи
          </h2>
          {upcoming.length === 0 ? (
            <p className="mt-2 text-[12.5px] text-muted">
              Записей пока нет. Можно записаться онлайн — выберите удобное время.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {upcoming.map((b) => {
                const st = BOOKING_STATUSES[b.status as keyof typeof BOOKING_STATUSES];
                return (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium">
                        {fmtDate(b.start_at)}, {fmtTime(b.start_at)} · {b.service || "ремонт"}
                      </p>
                      <p className="text-[11.5px] text-muted">
                        {b.duration} мин{b.master ? ` · мастер ${b.master}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <Badge tone={st?.tone ?? "slate"}>{st?.label ?? b.status}</Badge>
                      <CancelBookingButton token={token} bookingId={b.id} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <Button asChild variant="soft" size="sm" className="mt-3">
            <Link href={`/book?token=${encodeURIComponent(token)}`}>Записаться онлайн</Link>
          </Button>
        </section>

        <section className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <Car className="size-4 text-muted" /> Мои автомобили
          </h2>
          {cars.length === 0 ? (
            <p className="mt-2 text-[12.5px] text-muted">Автомобилей пока нет.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {cars.map((c) => (
                <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                  <span className="text-[13.5px] font-medium">{c.plate}</span>
                  <span className="text-[12px] text-muted">
                    {[c.make, c.model, c.year ? String(c.year) : ""].filter(Boolean).join(" ") || "—"}
                    {c.mileage ? ` · ${c.mileage.toLocaleString("ru-RU")} км` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <Wrench className="size-4 text-muted" /> История работ
          </h2>
          {orders.length === 0 ? (
            <p className="mt-2 text-[12.5px] text-muted">Заказ-нарядов пока нет.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {orders.map((o) => {
                const st = ORDER_STATUSES[o.status as keyof typeof ORDER_STATUSES];
                const due = Math.max(0, o.total - o.paid);
                return (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium">
                        №{o.number}
                        {o.plate ? ` · ${o.plate}` : ""}
                      </p>
                      <p className="text-[11.5px] text-muted">{fmtDateTime(o.created_at)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-right text-[12.5px] tabular-nums">
                        {money(o.total)}
                        {due > 0 ? (
                          <span className="block text-[11px] text-danger">долг {money(due)}</span>
                        ) : null}
                      </span>
                      <Badge tone={st?.tone ?? "slate"}>{st?.label ?? o.status}</Badge>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <FileText className="size-4 text-muted" /> Документы
          </h2>
          {docs.length === 0 ? (
            <p className="mt-2 text-[12.5px] text-muted">
              Документов пока нет — они появятся после закрытия наряда.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {docs.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">{d.number}</p>
                    <p className="text-[11.5px] text-muted">
                      {DOC_SHORT[d.kind] ?? d.kind} · {fmtDate(d.created_at)}
                    </p>
                  </div>
                  <a
                    href={`/my/${token}/doc/${d.id}`}
                    className="focus-ring rounded-lg border border-line px-2.5 py-1.5 text-[12px] font-medium text-brand transition-colors hover:bg-brand-soft"
                  >
                    Скачать PDF
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11.5px] text-muted">
          <span>{[s.org_city, s.org_address].filter(Boolean).join(", ") || s.org_name}</span>
          <span>Ссылка личная: не пересылайте её другим людям.</span>
        </footer>
      </main>
    </div>
  );
}
