import Link from "next/link";
import { Building2, Clock, Search, Star, Users, Wallet } from "lucide-react";
import { clientFilterCounts, clientTags, listClients, savedViews } from "@/lib/queries";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ClientDialog } from "@/components/clients/client-dialog";
import { ImportClientsCsv } from "@/components/clients/import-csv";
import { GenerateTestClients } from "@/components/clients/generate-test";
import { ClientsTable } from "@/components/clients/clients-table";
import { Empty } from "@/components/empty";
import { SavedViews } from "@/components/saved-views";
import { cn } from "@/lib/utils";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Sort = "name" | "visit" | "paid" | "orders";

/** Ссылка с сохранением остальных фильтров: `null` убирает параметр. */
function withParams(over: Record<string, string | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(over)) if (v) p.set(k, v);
  const s = p.toString();
  return `/clients${s ? `?${s}` : ""}`;
}

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    fav?: string;
    debt?: string;
    stale?: string;
    kind?: string;
    tag?: string;
    sort?: string;
  }>;
}) {
  const sp = await searchParams;
  const q = sp.q || "";
  const favoritesOnly = sp.fav === "1";
  const debtOnly = sp.debt === "1";
  const staleOnly = sp.stale === "90";
  const kind = sp.kind === "company" ? "company" : undefined;
  const tag = (sp.tag || "").trim().slice(0, 40);
  const sort = (["name", "visit", "paid", "orders"] as const).includes(sp.sort as Sort)
    ? (sp.sort as Sort)
    : "name";
  const me = await currentUser();
  const rows = listClients(q, {
    favorites: favoritesOnly,
    debt: debtOnly,
    staleDays: staleOnly ? 90 : 0,
    kind,
    tag: tag || undefined,
    sort,
  });
  const counts = clientFilterCounts();
  const tags = clientTags().slice(0, 8);
  const views = savedViews("/clients");
  const favoritesCount = rows.filter((c) => c.favorite).length;

  // Текущие фильтры — чтобы вкладки, сортировка и сброс не теряли друг друга.
  const current = {
    q: q || null,
    fav: favoritesOnly ? "1" : null,
    debt: debtOnly ? "1" : null,
    stale: staleOnly ? "90" : null,
    kind: kind || null,
    tag: tag || null,
    sort: sort === "name" ? null : sort,
  };
  const hasFilters = Boolean(q || favoritesOnly || debtOnly || staleOnly || kind || tag);

  const tab = (active: boolean) =>
    cn(
      "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] transition-colors",
      active ? "bg-brand text-white shadow-sm" : "border border-line bg-surface text-muted hover:text-ink"
    );

  return (
    <div>
      <PageHeader
        title="Клиенты"
        subtitle={
          debtOnly
            ? `${rows.length} с долгом · непогашенные остатки по нарядам`
            : staleOnly
              ? `${rows.length} без визитов 90+ дней · повод напомнить о ТО`
              : favoritesOnly
                ? `${rows.length} избранных · постоянники и VIP`
                : `${rows.length} в базе · поиск по имени, телефону и номеру авто`
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/clients/export"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[12px] text-muted transition hover:bg-surface-hover"
          >
            Экспорт
          </a>
          <a
            href="/print/qr-new"
            target="_blank"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[12px] text-muted transition hover:bg-surface-hover"
            title="Напечатать QR для новых клиентов"
          >
            QR новым
          </a>
          <ImportClientsCsv />
          {me?.role === "admin" ? <GenerateTestClients /> : null}
          <ClientDialog />
        </div>
      </PageHeader>

      <Card>
        <SavedViews views={views} currentHref={withParams(current)} me={{ id: me?.id ?? 0, role: me?.role ?? "master" }} />
        <form className="flex items-center gap-2 border-b border-line p-3" action="/clients">
          {favoritesOnly ? <input type="hidden" name="fav" value="1" /> : null}
          {debtOnly ? <input type="hidden" name="debt" value="1" /> : null}
          {staleOnly ? <input type="hidden" name="stale" value="90" /> : null}
          {kind ? <input type="hidden" name="kind" value="company" /> : null}
          {tag ? <input type="hidden" name="tag" value={tag} /> : null}
          {sort !== "name" ? <input type="hidden" name="sort" value={sort} /> : null}
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input
              name="q"
              defaultValue={q}
              placeholder="Найти клиента или автомобиль"
              className="pl-9"
            />
          </div>
          <Button type="submit" variant="secondary">
            Найти
          </Button>
          {hasFilters ? (
            <Button asChild variant="ghost">
              <Link href="/clients">Сбросить</Link>
            </Button>
          ) : null}
        </form>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2">
          <Link href={withParams({ ...current, fav: null, debt: null, stale: null, kind: null })} className={tab(!favoritesOnly && !debtOnly && !staleOnly && !kind)}>
            Все
          </Link>
          <Link href={withParams({ ...current, fav: "1", debt: null, stale: null, kind: null })} className={tab(favoritesOnly)}>
            <Star className={cn("size-3.5", favoritesOnly ? "fill-current" : "")} />
            Избранные{favoritesCount > 0 && favoritesOnly ? ` · ${favoritesCount}` : ""}
          </Link>
          <Link href={withParams({ ...current, debt: "1", fav: null, stale: null, kind: null })} className={tab(debtOnly)}>
            <Wallet className="size-3.5" />
            С долгом{counts.debt ? ` · ${counts.debt}` : ""}
          </Link>
          <Link href={withParams({ ...current, stale: "90", fav: null, debt: null, kind: null })} className={tab(staleOnly)}>
            <Clock className="size-3.5" />
            Давно не были{counts.stale ? ` · ${counts.stale}` : ""}
          </Link>
          {counts.company > 0 ? (
            <Link href={withParams({ ...current, kind: "company", fav: null, debt: null, stale: null })} className={tab(Boolean(kind))}>
              <Building2 className="size-3.5" />
              Компании · {counts.company}
            </Link>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2 text-[11.5px] text-muted">
          <span className="mr-1">Сортировка:</span>
          {(
            [
              { value: "name", label: "по имени" },
              { value: "visit", label: "по последнему визиту" },
              { value: "paid", label: "по сумме оплат" },
              { value: "orders", label: "по визитам" },
            ] as const
          ).map((s) => (
            <Link
              key={s.value}
              href={withParams({ ...current, sort: s.value === "name" ? null : s.value })}
              className={cn(
                "rounded-md px-2 py-1 transition-colors",
                sort === s.value ? "bg-surface-muted font-medium text-ink" : "hover:text-ink"
              )}
            >
              {s.label}
            </Link>
          ))}
          <span className="ml-auto hidden sm:block">Звёздочка поднимает клиента наверх списка</span>
        </div>

        {tags.length ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2 text-[11.5px] text-muted">
            <span className="mr-1">Теги:</span>
            {tags.map((t) => (
              <Link
                key={t.tag}
                href={withParams({ ...current, tag: tag === t.tag ? null : t.tag })}
                className={cn(
                  "rounded-full border px-2 py-0.5 transition-colors",
                  tag === t.tag
                    ? "border-brand/30 bg-brand-soft font-medium text-brand"
                    : "border-line bg-surface hover:text-ink"
                )}
              >
                {t.tag} · {t.count}
              </Link>
            ))}
          </div>
        ) : null}

        {rows.length === 0 ? (
          <Empty
            title={
              debtOnly
                ? "Долгов нет"
                : staleOnly
                  ? "Все недавно приезжали"
                  : favoritesOnly
                    ? "В избранном пока никого"
                    : kind
                      ? "Компаний нет"
                      : q
                        ? "Никого не нашли"
                        : "База клиентов пуста"
            }
            hint={
              debtOnly
                ? "У всех клиентов наряды оплачены полностью."
                : staleOnly
                  ? "За последние 90 дней были визиты у всех клиентов."
                  : favoritesOnly
                    ? "Отметьте клиента звёздочкой — он поднимется наверх списка."
                    : q
                      ? "Измените запрос или добавьте клиента."
                      : "Добавьте первого клиента — вместе с автомобилем."
            }
          />
        ) : (
          <ClientsTable
            canDelete={me?.role === "admin"}
            canBroadcast={me?.role === "admin"}
            rows={rows.map((c) => ({
              id: c.id,
              name: c.name,
              phone: c.phone || "",
              kind: c.kind || "person",
              inn: c.inn || null,
              note: c.note || null,
              cars: c.cars || null,
              orders_count: c.orders_count,
              total_paid: c.total_paid,
              debt: c.debt,
              tags: c.tags || null,
              last_visit: c.last_visit || null,
              favorite: c.favorite,
            }))}
          />
        )}
      </Card>

      <p className="mt-4 flex items-center gap-1.5 text-[11.5px] text-muted">
        <Users className="size-3.5" /> Карточка клиента связана с историей работ, автомобилями и документами.
      </p>
    </div>
  );
}
