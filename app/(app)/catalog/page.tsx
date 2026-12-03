import { Fragment } from "react";
import Link from "next/link";
import { Wrench, Package } from "lucide-react";
import { listParts, listServices } from "@/lib/queries";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/empty";
import { ServiceDialog, PartDialog } from "@/components/catalog/catalog-dialogs";
import { PartOrderButton } from "@/components/catalog/part-order-button";
import { PartStockDialog } from "@/components/catalog/part-stock";
import { subcategoriesOf } from "@/lib/catalog";
import { currentUser } from "@/lib/auth";
import { money } from "@/lib/utils";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string; active?: string }>;
}) {
  const sp = await searchParams;
  const tab = sp.tab === "parts" ? "parts" : "services";
  const q = (sp.q || "").trim().toLowerCase();
  const activeOnly = sp.active === "1";
  const match = (row: {
    name: string;
    active: number;
    category?: string;
    subcategory?: string;
    sku?: string | null;
  }) =>
    (!activeOnly || row.active) &&
    (!q ||
      `${row.name} ${row.category ?? ""} ${row.subcategory ?? ""} ${row.sku ?? ""}`
        .toLowerCase()
        .includes(q));
  const services = listServices(false).filter(match);
  const parts = listParts(false).filter(match);
  const user = await currentUser();
  const isAdmin = user?.role === "admin";

  const categories = [...new Set(services.map((s) => s.category))];
  const allSubs = [...new Set(services.map((s) => s.subcategory).filter(Boolean))];

  return (
    <div>
      <PageHeader
        title="Работы и запчасти"
        subtitle="Прайс для записей и заказ-нарядов. Цены подставляются автоматически."
      >
        {isAdmin ? tab === "parts" ? <PartDialog /> : <ServiceDialog subcategories={allSubs} /> : null}
      </PageHeader>

      <form method="get" action="/catalog" className="mb-3 flex flex-wrap items-center gap-2">
        {tab === "parts" ? <input type="hidden" name="tab" value="parts" /> : null}
        <input
          name="q"
          defaultValue={sp.q || ""}
          placeholder={tab === "parts" ? "Поиск: название, артикул" : "Поиск по работам и категориям"}
          className="h-9 min-w-[200px] flex-1 rounded-lg border border-line bg-surface px-3 text-[13px] outline-none focus:border-brand"
        />
        <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-[12px] text-muted">
          <input type="checkbox" name="active" value="1" defaultChecked={activeOnly} />
          Только активные
        </label>
        <button type="submit" className="h-9 rounded-lg bg-brand px-3 text-[12.5px] font-medium text-white">
          Найти
        </button>
        {q || activeOnly ? (
          <Link href={tab === "parts" ? "/catalog?tab=parts" : "/catalog"} className="text-[12px] text-muted hover:text-ink">
            Сбросить
          </Link>
        ) : null}
      </form>

      <div className="mb-3 flex gap-1.5">
        {[
          { key: "services", label: `Работы · ${services.filter((s) => s.active).length}`, href: "/catalog" },
          { key: "parts", label: `Запчасти · ${parts.filter((p) => p.active).length}`, href: "/catalog?tab=parts" },
        ].map((t) => (
          <Link
            key={t.key}
            href={t.href}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-[13px] transition-colors",
              tab === t.key
                ? "bg-brand text-white shadow-sm"
                : "border border-line bg-surface text-muted hover:text-ink"
            )}
          >
            {t.key === "services" ? <Wrench className="size-3.5" /> : <Package className="size-3.5" />}
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "services" ? (
        <div className="space-y-3">
          {categories.map((cat) => {
            const rows = services.filter((s) => s.category === cat);
            const subs = subcategoriesOf(services, cat);
            // «Шиномонтаж» и подобные категории показываем подкатегориями — иначе 141 строка подряд.
            const groups: { sub: string; rows: typeof rows }[] = subs.length
              ? subs.map((sub) => ({ sub, rows: rows.filter((s) => s.subcategory === sub) }))
              : [{ sub: "", rows }];
            const spread = rows.filter((s) => !s.subcategory);
            if (subs.length && spread.length) groups.push({ sub: "", rows: spread });
            return (
              <Card key={cat}>
                <div className="sticky top-16 z-10 flex items-center justify-between rounded-t-xl2 border-b border-line bg-surface/95 px-4 py-2.5 backdrop-blur">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[13px] font-semibold">{cat}</h2>
                    {subs.length ? <Badge tone="slate">{subs.length} подкатегорий</Badge> : null}
                  </div>
                  <span className="text-[11.5px] text-muted">
                    {rows.length} · {money(rows.reduce((sum, s) => sum + (s.active ? s.price : 0), 0))}
                  </span>
                </div>
                <Table>
                  <TBody>
                    {groups.map((g) => (
                      <Fragment key={g.sub || "-"}>
                        {g.sub ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="bg-surface-hover px-4 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted"
                            >
                              {g.sub} · {g.rows.length}
                            </td>
                          </tr>
                        ) : null}
                        {g.rows.map((s) => (
                          <Row key={s.id}>
                            <td className="w-full">
                              <span className={s.active ? "" : "text-muted line-through"}>{s.name}</span>
                              {!s.active ? (
                                <Badge tone="slate" className="ml-2">скрыта</Badge>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap text-[12px] text-muted">{s.duration} мин</td>
                            <td className="whitespace-nowrap text-right font-medium tabular-nums">{money(s.price)}</td>
                            <td className="w-10 text-right">
                              {isAdmin ? <ServiceDialog service={s} subcategories={allSubs} /> : null}
                            </td>
                          </Row>
                        ))}
                      </Fragment>
                    ))}
                  </TBody>
                </Table>
              </Card>
            );
          })}
          {services.length === 0 ? <Card><Empty title="Прайс пуст" hint="Добавьте первую работу." /></Card> : null}
        </div>
      ) : (
        <Card>
          {parts.length === 0 ? (
            <Empty title="Запчастей нет" hint="Добавьте запчасти, чтобы подставлять их в наряды." />
          ) : (
            <Table>
              <THead>
                <tr>
                  <th>Название</th>
                  <th>Артикул</th>
                  <th className="text-right">Остаток</th>
                  <th className="text-right">Минимум</th>
                  <th className="text-right">Себестоимость</th>
                  <th className="text-right">Цена</th>
                  <th />
                </tr>
              </THead>
              <TBody>
                {parts.map((p) => (
                  <Row key={p.id}>
                    <td className="w-full">
                      <span className={p.active ? "" : "text-muted line-through"}>{p.name}</span>
                      {!p.active ? <Badge tone="slate" className="ml-2">скрыта</Badge> : null}
                    </td>
                    <td className="font-mono text-[11.5px] text-muted">{p.sku || "—"}</td>
                    <td className="text-right tabular-nums">
                      <span className={p.min_qty > 0 && p.stock <= p.min_qty ? "font-medium text-danger" : ""}>{p.stock}</span>
                      {p.min_qty > 0 && p.stock <= p.min_qty ? (
                        <span className="ml-1.5 align-middle text-[10px] uppercase text-danger">мало</span>
                      ) : null}
                    </td>
                    <td className="text-right tabular-nums text-muted">{p.min_qty > 0 ? p.min_qty : "—"}</td>
                    <td className="text-right tabular-nums text-muted">{money(p.cost)}</td>
                    <td className="text-right font-medium tabular-nums">{money(p.price)}</td>
                    <td className="whitespace-nowrap text-right">
                      {isAdmin && p.min_qty > 0 && p.stock <= p.min_qty ? (
                        <span className="mr-2"><PartOrderButton partId={p.id} ordered={Boolean(p.ordered_at)} /></span>
                      ) : null}
                      {isAdmin ? (
                        <span className="mr-2 inline-block align-middle">
                          <PartStockDialog part={{ id: p.id, name: p.name, stock: p.stock, minQty: p.min_qty, supplier: p.supplier }} />
                        </span>
                      ) : null}
                      {isAdmin ? <PartDialog part={{ ...p, minQty: p.min_qty, supplier: p.supplier }} /> : null}
                    </td>
                  </Row>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}
    </div>
  );
}
