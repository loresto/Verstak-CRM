import Link from "next/link";
import { Search, Star, Users } from "lucide-react";
import { listClients } from "@/lib/queries";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ClientDialog } from "@/components/clients/client-dialog";
import { ImportClientsCsv } from "@/components/clients/import-csv";
import { GenerateTestClients } from "@/components/clients/generate-test";
import { ClientsTable } from "@/components/clients/clients-table";
import { Empty } from "@/components/empty";
import { cn } from "@/lib/utils";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; fav?: string }>;
}) {
  const { q, fav } = await searchParams;
  const me = await currentUser();
  const favoritesOnly = fav === "1";
  const rows = listClients(q, { favorites: favoritesOnly });
  const favoritesCount = favoritesOnly ? rows.length : rows.filter((c) => c.favorite).length;
  const qs = q ? `q=${encodeURIComponent(q)}` : "";
  const tabAll = `/clients${qs ? `?${qs}` : ""}`;
  const tabFav = `/clients?fav=1${qs ? `&${qs}` : ""}`;

  return (
    <div>
      <PageHeader
        title="Клиенты"
        subtitle={
          favoritesOnly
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
        <form className="flex items-center gap-2 border-b border-line p-3" action="/clients">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input
              name="q"
              defaultValue={q || ""}
              placeholder="Найти клиента или автомобиль"
              className="pl-9"
            />
          </div>
          <Button type="submit" variant="secondary">
            Найти
          </Button>
          {q ? (
            <Button asChild variant="ghost">
              <Link href="/clients">Сбросить</Link>
            </Button>
          ) : null}
        </form>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2">
          <Link
            href={tabAll}
            className={cn(
              "inline-flex h-8 items-center rounded-lg px-3 text-[12.5px] transition-colors",
              !favoritesOnly
                ? "bg-brand text-white shadow-sm"
                : "border border-line bg-surface text-muted hover:text-ink"
            )}
          >
            Все
          </Link>
          <Link
            href={tabFav}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] transition-colors",
              favoritesOnly
                ? "bg-brand text-white shadow-sm"
                : "border border-line bg-surface text-muted hover:text-ink"
            )}
          >
            <Star className={cn("size-3.5", favoritesOnly ? "fill-current" : "")} />
            Избранные{favoritesCount > 0 ? ` · ${favoritesCount}` : ""}
          </Link>
          <span className="ml-auto hidden text-[11.5px] text-muted sm:block">
            Звёздочка поднимает клиента наверх списка
          </span>
        </div>

        {rows.length === 0 ? (
          <Empty
            title={
              favoritesOnly
                ? "В избранном пока никого"
                : q
                  ? "Никого не нашли"
                  : "База клиентов пуста"
            }
            hint={
              favoritesOnly
                ? "Отметьте клиента звёздочкой — он поднимется наверх списка."
                : q
                  ? "Измените запрос или добавьте клиента."
                  : "Добавьте первого клиента — вместе с автомобилем."
            }
          />
        ) : (
          <ClientsTable
            canDelete={me?.role === "admin"}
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
