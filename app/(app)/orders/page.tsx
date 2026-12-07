import Link from "next/link";
import { Download, Search, Plus, ClipboardList } from "lucide-react";
import { listMasters, listOrders, savedViews } from "@/lib/queries";
import { ORDER_STATUS_LIST } from "@/lib/constants";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { OrderStatusBadge } from "@/components/status";
import { Empty } from "@/components/empty";
import { SavedViews } from "@/components/saved-views";
import { currentUser } from "@/lib/auth";
import { fmtDate } from "@/lib/date";
import { money } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { bulkChangeMaster, bulkCreateActs, bulkPrintActs } from "./actions";

export const dynamic = "force-dynamic";

const TABS = [
  { value: "all", label: "Все" },
  { value: "active", label: "В работе" },
  ...ORDER_STATUS_LIST.map((s) => ({ value: s.value, label: s.label })),
];

type Params = {
  status?: string;
  q?: string;
  item?: string;
  master?: string;
  pay?: string;
  from?: string;
  to?: string;
  parts?: string;
  nodocs?: string;
};

/** Строка запроса с сохранением остальных фильтров; `null` убирает параметр. */
function query(
  sp: Record<string, string | null | undefined>,
  over: Record<string, string | null> = {}
): string {
  const merged: Record<string, string | null | undefined> = { ...sp, ...over };
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
  return p.toString();
}

function tabHref(status: string, sp: Record<string, string | null | undefined>): string {
  const qs = query(sp, { status: status === "all" ? null : status });
  return `/orders${qs ? `?${qs}` : ""}`;
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const me = await currentUser();
  const status = sp.status || "all";
  const q = sp.q || "";
  const item = sp.item || "";
  const pay = sp.pay === "debt" || sp.pay === "paid" ? sp.pay : "";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from || "") ? sp.from! : "";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.to || "") ? sp.to! : "";
  const masterParam = sp.master || "";
  const masterId = /^\d+$/.test(masterParam) ? Number(masterParam) : undefined;
  const noMaster = masterParam === "none";
  const waitingParts = sp.parts === "1";
  const noDocs = sp.nodocs === "1";

  const rows = listOrders({
    status,
    q,
    item,
    masterId,
    noMaster,
    unpaid: pay === "debt",
    paid: pay === "paid",
    from,
    to,
    waitingParts,
    noDocs,
    limit: 300,
  });
  const masters = listMasters();
  const total = rows.reduce((s, o) => s + o.total, 0);
  const debt = rows.reduce((s, o) => s + Math.max(0, o.total - o.paid), 0);
  const filtered = Boolean(q || item || pay || from || to || masterParam || waitingParts || noDocs);
  const views = savedViews("/orders");
  const currentQs = query(sp);
  const currentHref = `/orders${currentQs ? `?${currentQs}` : ""}`;
  const canBulk = me?.role === "admin" || me?.role === "manager";

  const filterLink = (on: boolean) =>
    cn(
      "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] transition-colors",
      on ? "bg-brand-soft font-medium text-brand" : "border border-line bg-surface text-muted hover:text-ink"
    );

  return (
    <div>
      <PageHeader
        title="Заказ-наряды"
        subtitle={`${rows.length} нарядов · итоги по фильтру: ${money(total)} · долг ${money(debt)}`}
      >
        <Button asChild size="sm" variant="secondary">
          <a href={`/api/orders/export?${currentQs}`} target="_blank">
            <Download className="size-4" /> Экспорт
          </a>
        </Button>
        <Button asChild size="sm">
          <Link href="/orders/new">
            <Plus className="size-4" /> Новый наряд
          </Link>
        </Button>
      </PageHeader>

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={tabHref(t.value, sp)}
            className={cn(
              "inline-flex h-8 items-center rounded-lg px-3 text-[12.5px] transition-colors",
              status === t.value
                ? "bg-brand text-white shadow-sm"
                : "border border-line bg-surface text-muted hover:text-ink"
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <Link href={tabHref(status, { ...sp, parts: waitingParts ? null : "1", nodocs: null })} className={filterLink(waitingParts)}>
          Ждут запчасти
        </Link>
        <Link href={tabHref(status, { ...sp, nodocs: noDocs ? null : "1", parts: null })} className={filterLink(noDocs)}>
          Без документов
        </Link>
      </div>

      <Card>
        <SavedViews views={views} currentHref={currentHref} me={{ id: me?.id ?? 0, role: me?.role ?? "master" }} />

        <form className="space-y-2 border-b border-line p-3" action="/orders">
          <input type="hidden" name="status" value={status} />
          {waitingParts ? <input type="hidden" name="parts" value="1" /> : null}
          {noDocs ? <input type="hidden" name="nodocs" value="1" /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input name="q" defaultValue={q} placeholder="Номер, клиент, телефон, госномер, VIN" className="pl-9" />
            </div>
            <Input
              name="item"
              defaultValue={item}
              placeholder="Работа или запчасть"
              aria-label="Работа или запчасть"
              className="w-[190px]"
            />
            <Button type="submit" variant="secondary">
              Найти
            </Button>
            {filtered ? (
              <Button asChild variant="ghost">
                <Link href={`/orders?status=${status}`}>Сбросить</Link>
              </Button>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <Select name="master" defaultValue={masterParam} aria-label="Мастер" className="sm:w-[170px]">
              <option value="">Все мастера</option>
              {masters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
              <option value="none">Без мастера</option>
            </Select>
            <Select name="pay" defaultValue={pay} aria-label="Оплата" className="sm:w-[160px]">
              <option value="">Любая оплата</option>
              <option value="debt">С долгом</option>
              <option value="paid">Оплачены полностью</option>
            </Select>
            <label className="flex items-center gap-1.5 text-[11.5px] text-muted">
              с
              <Input type="date" name="from" defaultValue={from} aria-label="С даты" className="h-8 w-[135px] px-2 text-[12px]" />
            </label>
            <label className="flex items-center gap-1.5 text-[11.5px] text-muted">
              по
              <Input type="date" name="to" defaultValue={to} aria-label="По дату" className="h-8 w-[135px] px-2 text-[12px]" />
            </label>
            <span className="col-span-2 text-[11px] text-muted sm:col-span-1 sm:ml-auto">
              Период — по дате создания наряда
            </span>
          </div>
        </form>

        <form action={bulkChangeMaster}>
          {canBulk ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-hover px-3 py-2">
              <span className="text-[11.5px] text-muted">Отмеченные наряды:</span>
              <Select name="master_id" defaultValue="" aria-label="Новый мастер" className="h-8 w-[170px] text-[12px]">
                <option value="">— мастер —</option>
                {masters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
              <Button type="submit" size="sm" variant="secondary">
                Сменить мастера
              </Button>
              <Button type="submit" size="sm" variant="secondary" formAction={bulkCreateActs}>
                Создать акты
              </Button>
              <Button type="submit" size="sm" variant="secondary" formAction={bulkPrintActs}>
                Печать актов
              </Button>
              <span className="ml-auto hidden text-[11px] text-muted sm:block">
                Отметьте строки слева, затем выберите действие
              </span>
            </div>
          ) : null}

          {rows.length === 0 ? (
            <Empty
              title="Нарядов нет"
              hint="Создайте первый заказ-наряд или измените фильтр."
            />
          ) : (
            <Table>
              <THead>
                <tr>
                  {canBulk ? <th className="w-9 pl-3 pr-0"><span className="sr-only">Выбрать</span></th> : null}
                  <th>Наряд</th>
                  <th>Клиент</th>
                  <th>Автомобиль</th>
                  <th>Мастер</th>
                  <th>Статус</th>
                  <th>Готовность</th>
                  <th>Дата</th>
                  <th className="text-right">Итого</th>
                  <th className="text-right">Оплачено</th>
                </tr>
              </THead>
              <TBody>
                {rows.map((o) => (
                  <Row key={o.id}>
                    {canBulk ? (
                      <td className="w-9 pl-3 pr-0">
                        <input
                          type="checkbox"
                          name="ids"
                          value={o.id}
                          aria-label={`Выбрать наряд ${o.number}`}
                          className="size-4"
                        />
                      </td>
                    ) : null}
                    <td>
                      <Link href={`/orders/${o.id}`} className="font-mono text-[12.5px] font-medium hover:text-brand">
                        {o.number}
                      </Link>
                      {o.docs_count > 0 ? (
                        <span className="ml-1.5 text-[10px] text-muted">док.</span>
                      ) : null}
                    </td>
                    <td>
                      <Link href={`/orders/${o.id}`} className="block hover:text-brand">
                        <p className="text-[13px] font-medium">{o.client_name || "—"}</p>
                        <p className="text-[11px] text-muted">{o.client_phone || ""}</p>
                      </Link>
                    </td>
                    <td>
                      <Link href={`/orders/${o.id}`} className="block hover:text-brand">
                        <p className="font-mono text-[11.5px]">{o.plate || "—"}</p>
                        <p className="text-[11px] text-muted">{[o.make, o.model].filter(Boolean).join(" ")}</p>
                      </Link>
                    </td>
                    <td className="text-[12.5px] text-muted">{o.master_name?.split(" ")[0] || "—"}</td>
                    <td><OrderStatusBadge status={o.status} /></td>
                    <td className="min-w-[90px]">
                      {o.items_count > 0 ? (
                        <div className="flex items-center gap-1.5">
                          <div className="h-1 w-12 overflow-hidden rounded-full bg-surface-sunken">
                            <div
                              className={`h-full rounded-full ${o.done_count === o.items_count ? "bg-success-bright" : "bg-brand"}`}
                              style={{ width: `${Math.round((o.done_count / o.items_count) * 100)}%` }}
                            />
                          </div>
                          <span className="text-[11px] tabular-nums text-muted">
                            {o.done_count}/{o.items_count}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap text-[12px] text-muted">{fmtDate(o.created_at)}</td>
                    <td className="text-right font-medium tabular-nums">{money(o.total)}</td>
                    <td className="text-right tabular-nums">
                      <span className={o.total - o.paid > 0 ? "text-danger" : "text-muted"}>
                        {money(o.paid)}
                      </span>
                    </td>
                  </Row>
                ))}
              </TBody>
            </Table>
          )}
        </form>
      </Card>

      <p className="mt-4 flex items-center gap-1.5 text-[11.5px] text-muted">
        <ClipboardList className="size-3.5" /> Из наряда создаются акт, счёт и договор-заказ.
      </p>
    </div>
  );
}
