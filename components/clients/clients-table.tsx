"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { FavoriteButton } from "@/components/clients/favorite-button";
import { deleteClients } from "@/app/(app)/clients/actions";
import { fmtPhone, money } from "@/lib/utils";
import { fmtDate } from "@/lib/date";

export type ClientTableRow = {
  id: number;
  name: string;
  phone: string;
  kind: string;
  inn: string | null;
  note: string | null;
  cars: string | null;
  orders_count: number;
  total_paid: number;
  debt: number;
  tags: string | null;
  last_visit: string | null;
  favorite: number | boolean;
};

/** Список клиентов: галочки для удаления пачкой, поиск и вся статистика — в одной таблице. */
export function ClientsTable({
  rows,
  canDelete,
  canBroadcast,
}: {
  rows: ClientTableRow[];
  canDelete: boolean;
  canBroadcast: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<number[]>([]);
  const [pending, start] = useTransition();

  // После удаления или поиска некоторые строки исчезают — чистим выбор по живым id.
  const alive = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const picked = selected.filter((id) => alive.has(id));
  const allSelected = rows.length > 0 && picked.length === rows.length;

  function toggle(id: number) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleAll() {
    setSelected(allSelected ? [] : rows.map((r) => r.id));
  }

  function remove() {
    if (picked.length === 0) return;
    if (
      !confirm(
        `Удалить клиентов: ${picked.length}? Автомобили удалятся вместе с ними, история нарядов и документы останутся.`
      )
    ) {
      return;
    }
    start(async () => {
      const res = await deleteClients(picked);
      if (!res.ok) {
        toast.error(res.error || "Не удалилось");
        return;
      }
      toast.success(`Удалено клиентов: ${res.deleted ?? 0}`);
      setSelected([]);
      router.refresh();
    });
  }

  return (
    <>
      {picked.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-brand/20 bg-brand-soft px-3 py-2">
          <span className="text-[12.5px] font-medium text-brand">Выбрано: {picked.length}</span>
          <Button size="sm" variant="ghost" onClick={() => setSelected([])} disabled={pending}>
            <X className="size-3.5" /> Снять
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => window.open(`/api/clients/export?ids=${picked.join(",")}`, "_blank")}
          >
            Экспорт выбранных
          </Button>
          {canBroadcast ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => router.push(`/broadcast?clients=${picked.join(",")}`)}
            >
              В рассылку
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="danger-ghost"
            className="ml-auto"
            onClick={remove}
            disabled={pending}
          >
            <Trash2 className="size-3.5" /> {pending ? "Удаляем…" : "Удалить выбранных"}
          </Button>
        </div>
      ) : null}

      <Table>
        <THead>
          <tr>
            {canDelete ? (
              <th className="w-9 pl-3 pr-0">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Выбрать всех клиентов"
                  className="size-4"
                />
              </th>
            ) : null}
            <th className="w-9">
              <span className="sr-only">Избранное</span>
            </th>
            <th>Клиент</th>
            <th>Телефон</th>
            <th>Автомобили</th>
            <th className="text-right">Визитов</th>
            <th className="text-right">Оплачено</th>
            <th className="text-right">Долг</th>
            <th>Последний визит</th>
          </tr>
        </THead>
        <TBody>
          {rows.map((c) => {
            const on = picked.includes(c.id);
            return (
              <Row key={c.id} className={on ? "bg-brand-soft/40" : undefined}>
                {canDelete ? (
                  <td className="w-9 pl-3 pr-0">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggle(c.id)}
                      aria-label={`Выбрать ${c.name}`}
                      className="size-4"
                    />
                  </td>
                ) : null}
                <td className="w-9 pl-2 pr-1">
                  <FavoriteButton id={c.id} favorite={Boolean(c.favorite)} />
                </td>
                <td>
                  <div className="flex items-center gap-1.5">
                    <Link href={`/clients/${c.id}`} className="font-medium hover:text-brand">
                      {c.name}
                    </Link>
                    {c.kind === "company" ? (
                      <span className="text-[10px] uppercase tracking-wide text-muted">орг.</span>
                    ) : null}
                  </div>
                  {c.kind === "company" && c.inn ? (
                    <p className="text-[11px] text-muted">ИНН {c.inn}</p>
                  ) : c.note ? (
                    <p className="max-w-[220px] truncate text-[11.5px] text-muted">{c.note}</p>
                  ) : null}
                  {c.tags ? (
                    <p className="mt-1 flex flex-wrap gap-1">
                      {c.tags
                        .split(",")
                        .map((t) => t.trim())
                        .filter(Boolean)
                        .map((t) => (
                          <span key={t} className="rounded-md bg-surface-sunken px-1.5 py-0.5 text-[10px] text-muted">
                            {t}
                          </span>
                        ))}
                    </p>
                  ) : null}
                </td>
                <td className="whitespace-nowrap text-[12.5px] text-muted">
                  {c.phone ? (
                    <a href={`tel:+7${c.phone}`} className="hover:text-ink">
                      {fmtPhone(c.phone)}
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="text-[12.5px]">
                  {c.cars ? (
                    <span className="font-mono text-[11.5px] tracking-tight">{c.cars}</span>
                  ) : (
                    <span className="text-muted">нет авто</span>
                  )}
                </td>
                <td className="text-right tabular-nums">{c.orders_count}</td>
                <td className="text-right tabular-nums">{money(c.total_paid)}</td>
                <td className="text-right tabular-nums">
                  {c.debt > 0 ? <span className="text-danger">{money(c.debt)}</span> : <span className="text-muted">—</span>}
                </td>
                <td className="whitespace-nowrap text-[12.5px] text-muted">
                  {c.last_visit ? fmtDate(c.last_visit) : "—"}
                </td>
              </Row>
            );
          })}
        </TBody>
      </Table>
    </>
  );
}
