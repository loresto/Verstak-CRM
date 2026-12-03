"use client";

import { masterColor } from "@/lib/theme";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarDays, CheckCircle2, Circle, GripVertical, Phone, Wrench } from "lucide-react";
import { BookingDialog } from "@/components/bookings/calendar";
import { bookingToOrder, setBookingStatus } from "@/app/(app)/bookings/actions";
import { BOOKING_STATUSES } from "@/lib/constants";
import type { BookingRow } from "@/lib/types";
import type { ClientOption } from "@/lib/queries";
import { fmtDate, fmtDayLong, todayISO } from "@/lib/date";
import { cn, fmtPhone, money } from "@/lib/utils";

const COLUMNS = [
  { key: "new", label: "Новые", tone: "bg-warning-soft border-warning-line" },
  { key: "confirmed", label: "Подтверждены", tone: "bg-info-soft border-info-line" },
  { key: "done", label: "Выполнены", tone: "bg-success-soft border-success-line" },
  { key: "no_show", label: "Не приехали", tone: "bg-surface-sunken border-line-strong" },
] as const;

const STATUS_OPTIONS = [
  { value: "new", label: "Новая" },
  { value: "confirmed", label: "Подтверждена" },
  { value: "done", label: "Выполнена" },
  { value: "no_show", label: "Не приехал" },
  { value: "canceled", label: "Отменена" },
];

export function BookingBoard({
  bookings,
  masters,
  services,
  clients,
}: {
  bookings: BookingRow[];
  masters: { id: number; name: string; color: string }[];
  services: { id: number; name: string; price: number; duration: number; category: string; subcategory: string }[];
  clients: ClientOption[];
}) {
  const router = useRouter();
  const [edit, setEdit] = useState<BookingRow | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const draggedAt = useRef(0);

  function move(id: number, status: string) {
    start(async () => {
      const res = await setBookingStatus(id, status);
      if (!res.ok) {
        toast.error(res.error || "Не получилось");
        return;
      }
      toast.success(`Статус: ${BOOKING_STATUSES[status as keyof typeof BOOKING_STATUSES]?.label || status}`);
      router.refresh();
    });
  }

  function toOrder(id: number) {
    start(async () => {
      const res = await bookingToOrder(id);
      if (res && !res.ok) toast.error(res.error || "Не удалось создать наряд");
      else router.refresh();
    });
  }

  // Пустые колонки не занимают полэкрана: их видно только счётчиком.
  const shown = COLUMNS.filter((c) => bookings.some((b) => b.status === c.key));
  const hidden = COLUMNS.filter((c) => !bookings.some((b) => b.status === c.key));
  const columns = shown.length ? shown : COLUMNS.slice(0, 2);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted">
          Меню на карточке — сменить статус с телефона, «В наряд» — сразу создать заказ-наряд.
          Перетаскивание работает и на компьютере.
        </p>
        <Link
          href="/bookings?view=week"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[12px] text-muted transition-colors hover:text-ink"
        >
          <CalendarDays className="size-3.5" /> Календарь
        </Link>
      </div>

      <div
        className={cn(
          "grid grid-cols-1 gap-2.5 sm:grid-cols-2",
          columns.length >= 3 && "min-[1100px]:grid-cols-4",
          columns.length === 2 && "min-[900px]:grid-cols-2"
        )}
      >
        {columns.map((col) => {
          const list = bookings
            .filter((b) => b.status === col.key)
            .sort((a, b) => a.start_at.localeCompare(b.start_at));
          const isOver = over === col.key;
          const days = [...new Set(list.map((b) => b.start_at.slice(0, 10)))];
          return (
            <div
              key={col.key}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(col.key);
              }}
              onDragLeave={() => setOver((v) => (v === col.key ? null : v))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = Number(e.dataTransfer.getData("text/plain"));
                if (id && id !== dragId) move(id, col.key);
                else if (dragId) move(dragId, col.key);
                setDragId(null);
              }}
              className={cn(
                "flex min-h-[180px] flex-col rounded-xl2 border bg-surface-hover transition-colors",
                col.tone,
                isOver && "border-brand ring-2 ring-brand/15"
              )}
            >
              <div className="flex items-center justify-between gap-2 border-b border-black/5 px-2.5 py-2 min-[1100px]:px-3.5 min-[1100px]:py-2.5">
                <p className="text-[12.5px] font-semibold">{col.label}</p>
                <span className="rounded-full bg-surface/80 px-2 py-0.5 text-[10.5px] tabular-nums text-muted">
                  {list.length}
                </span>
              </div>

              <div className="flex-1 space-y-2 p-1.5 min-[1100px]:p-2">
                {list.length === 0 ? (
                  <p className="px-2 py-6 text-center text-[11.5px] text-muted">
                    {pending ? "Обновляем…" : "Пусто"}
                  </p>
                ) : (
                  days.map((day) => (
                    <div key={day} className="space-y-2">
                      <p className="px-1 text-[10px] font-medium uppercase tracking-wide text-muted">
                        {fmtDayLong(day)}
                      </p>
                      {list
                        .filter((b) => b.start_at.slice(0, 10) === day)
                        .map((b) => (
                          <article
                            key={b.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData("text/plain", String(b.id));
                              e.dataTransfer.effectAllowed = "move";
                              setDragId(b.id);
                              draggedAt.current = Date.now();
                            }}
                            onDragEnd={() => setDragId(null)}
                            className={cn(
                              "cursor-grab rounded-xl border border-line bg-surface p-2 shadow-sm transition active:cursor-grabbing min-[1100px]:p-2.5",
                              dragId === b.id ? "opacity-45" : "hover:border-brand/30 hover:shadow-md"
                            )}
                          >
                            <div
                              className="flex items-start justify-between gap-1.5"
                              onClick={() => {
                                if (Date.now() - draggedAt.current < 250) return;
                                setEdit(b);
                              }}
                            >
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold tabular-nums">
                                  {fmtDate(b.start_at)} · {b.start_at.slice(11, 16)}
                                </p>
                                <p className="truncate text-[12.5px] font-medium">{b.client_name || "Клиент"}</p>
                              </div>
                              <GripVertical className="size-3.5 shrink-0 text-muted-soft" />
                            </div>

                            {b.client_phone ? (
                              <a
                                href={`tel:+7${b.client_phone}`}
                                className="mt-0.5 flex items-center gap-1 text-[10.5px] text-muted hover:text-ink"
                              >
                                <Phone className="size-3" /> {fmtPhone(b.client_phone)}
                              </a>
                            ) : null}

                            <p className="mt-1 truncate text-[11px] text-muted">
                              {[b.make, b.model].filter(Boolean).join(" ") || "Автомобиль не указан"}
                              {b.plate ? <span className="font-mono"> · {b.plate}</span> : null}
                            </p>

                            <div className="mt-1.5 rounded-lg bg-surface-hover px-2 py-1.5">
                              {b.works && b.works.length > 0 ? (
                                <>
                                  <p className="truncate text-[11px] text-brand">
                                    {b.works.filter((w) => w.done).length}/{b.works.length} работ · наряд{" "}
                                    {b.order_number}
                                  </p>
                                  <ul className="mt-1 space-y-0.5">
                                    {b.works.slice(0, 3).map((w, i) => (
                                      <li key={i} className="flex items-center gap-1 truncate text-[10.5px]">
                                        {w.done ? (
                                          <CheckCircle2 className="size-2.5 shrink-0 text-success-bright" />
                                        ) : (
                                          <Circle className="size-2.5 shrink-0 text-muted-soft" />
                                        )}
                                        <span className={cn("truncate", w.done && "text-muted line-through")}>
                                          {w.name}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                  {b.works.length > 3 ? (
                                    <p className="text-[10px] text-muted">и ещё {b.works.length - 3}</p>
                                  ) : null}
                                </>
                              ) : (
                                <p className="truncate text-[11px] text-muted">
                                  {b.service_name || "Услуга не выбрана"}
                                  {b.service_price ? ` · ${money(b.service_price)}` : ""}
                                </p>
                              )}
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-surface px-1.5 py-0.5 text-[9.5px] font-medium text-muted ring-1 ring-line">
                                Пост {b.post}
                              </span>
                              <span className="inline-flex min-w-0 items-center gap-1 text-[9.5px] text-muted">
                                <span
                                  className="size-1.5 shrink-0 rounded-full"
                                  style={{ background: masterColor(b.master_color) }}
                                />
                                <span className="truncate">{b.master_name || "без мастера"}</span>
                              </span>
                              <span className="text-[9.5px] text-muted">{b.duration} мин</span>
                            </div>

                            <div className="mt-2 flex items-center gap-1.5 border-t border-line pt-2">
                              <select
                                aria-label="Статус записи"
                                value={b.status}
                                onChange={(e) => move(b.id, e.target.value)}
                                className="h-7 min-w-0 flex-1 rounded-md border border-line bg-surface px-1.5 text-[10.5px] text-muted"
                              >
                                {STATUS_OPTIONS.map((s) => (
                                  <option key={s.value} value={s.value}>
                                    {s.label}
                                  </option>
                                ))}
                              </select>
                              {!b.order_number && (b.status === "new" || b.status === "confirmed") ? (
                                <button
                                  type="button"
                                  onClick={() => toOrder(b.id)}
                                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-brand px-2 text-[10.5px] font-medium text-white"
                                >
                                  <Wrench className="size-3" /> В наряд
                                </button>
                              ) : null}
                            </div>
                          </article>
                        ))}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
        <span>
          {fmtDayLong(todayISO())} · в доске {bookings.length} записей
        </span>
        {hidden.length ? (
          <span>
            Скрыты пустые: {hidden.map((h) => h.label).join(", ")}
          </span>
        ) : null}
      </div>

      <BookingDialog
        key={edit ? `board-${edit.id}` : "board-closed"}
        form={edit ? { mode: "edit", booking: edit } : null}
        onClose={() => setEdit(null)}
        masters={masters}
        services={services}
        clients={clients}
        onSaved={() => {
          setEdit(null);
          router.refresh();
        }}
      />
    </>
  );
}
