"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { masterColor } from "@/lib/theme";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  CalendarPlus,
  Clock,
  Check,
  CheckCircle2,
  Circle,
  Trash2,
  ClipboardPlus,
} from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import {
  createBooking,
  updateBooking,
  deleteBooking,
  bookingToOrder,
  setBookingStatus,
} from "@/app/(app)/bookings/actions";
import { FreeSlotsDialog } from "@/components/bookings/free-slots";
import { ClientPicker } from "@/components/bookings/client-picker";
import type { BookingRow, FreeSlot } from "@/lib/types";
import type { ClientOption } from "@/lib/queries";
import { BOOKING_STATUSES } from "@/lib/constants";
import { addDays, fmtDate, fmtDayLong, isoDate, minutesOf, startOfWeek, WEEKDAYS } from "@/lib/date";
import { cn, fmtPhone, money } from "@/lib/utils";
import { groupServices } from "@/lib/catalog";

const SLOT_H = 48;

type FormState =
  | { mode: "new"; date: string; time: string; post?: number; duration?: number }
  | { mode: "edit"; booking: BookingRow };

function endTime(startAt: string, duration: number) {
  const end = minutesOf(startAt) + duration;
  return `${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

export function BookingCalendar({
  bookings,
  masters,
  services,
  clients,
  anchor,
  view,
  masterId,
  post,
  openNew,
}: {
  bookings: BookingRow[];
  masters: { id: number; name: string; color: string }[];
  services: { id: number; name: string; price: number; duration: number; category: string; subcategory: string }[];
  clients: ClientOption[];
  anchor: string;
  view: "week" | "day";
  masterId?: number;
  post?: number;
  openNew?: boolean;
}) {
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [hover, setHover] = useState<{ b: BookingRow; x: number; y: number } | null>(null);
  const [openedNew, setOpenedNew] = useState(false);
  const anchorDate = new Date(anchor + "T00:00:00");
  const days =
    view === "week"
      ? Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchorDate), i))
      : [anchorDate];

  // Автооткрытие формы из «Новая запись» в шапке
  useEffect(() => {
    if (!openNew || openedNew) return;
    setOpenedNew(true);
    const now = new Date();
    const rounded = Math.min(19 * 60, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30);
    setForm({
      mode: "new",
      date: isoDate(now),
      time: `${String(Math.floor(rounded / 60)).padStart(2, "0")}:${String(rounded % 60).padStart(2, "0")}`,
    });
  }, [openNew, openedNew]);

  const startMin = 8 * 60;
  const endMin = 21 * 60;
  const slots = useMemo(() => {
    const out: number[] = [];
    for (let m = startMin; m <= endMin; m += 30) out.push(m);
    return out;
  }, []);
  const gridH = ((endMin - startMin) / 30) * SLOT_H;
  // Колонки дней не сжимаются уже 196px: текст записи читается, а при нехватке
  // ширины календарь прокручивается по горизонтали (шкала часов остаётся слева).
  const dayCols =
    view === "week"
      ? `repeat(${days.length}, minmax(var(--cal-day-min, 196px), 1fr))`
      : "minmax(0, 1fr)";

  const href = (d: Date) =>
    `/bookings?view=${view}&date=${isoDate(d)}${masterId ? `&master=${masterId}` : ""}${post ? `&post=${post}` : ""}`;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <Button asChild variant="secondary" size="icon" aria-label="Предыдущий период">
            <Link href={href(addDays(anchorDate, view === "week" ? -7 : -1))}>
              <ChevronLeft className="size-4" />
            </Link>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href={href(new Date())}>Сегодня</Link>
          </Button>
          <Button asChild variant="secondary" size="icon" aria-label="Следующий период">
            <Link href={href(addDays(anchorDate, view === "week" ? 7 : 1))}>
              <ChevronRight className="size-4" />
            </Link>
          </Button>
          <p className="ml-1 whitespace-nowrap text-[12.5px] font-medium sm:ml-2 sm:text-[14px]">
            {view === "week"
              ? `${fmtDate(isoDate(days[0]))} — ${fmtDate(isoDate(days[6]))}`
              : fmtDayLong(anchor)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-line bg-surface p-0.5">
            {(["week", "day"] as const).map((v) => (
              <Link
                key={v}
                href={`/bookings?view=${v}&date=${anchor}${masterId ? `&master=${masterId}` : ""}${post ? `&post=${post}` : ""}`}
                className={cn(
                  "rounded-md px-2.5 py-1 text-[12px] transition-colors",
                  view === v ? "bg-brand-soft font-medium text-brand" : "text-muted hover:text-ink"
                )}
              >
                {v === "week" ? "Неделя" : "День"}
              </Link>
            ))}
            <Link
              href={`/bookings?view=board&date=${anchor}${masterId ? `&master=${masterId}` : ""}${post ? `&post=${post}` : ""}`}
              className="rounded-md px-2.5 py-1 text-[12px] text-muted transition-colors hover:text-ink"
            >
              Доски
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <FreeSlotsDialog
              masters={masters}
              onPick={(slot: FreeSlot, duration: number) =>
                setForm({ mode: "new", date: slot.date, time: slot.time, post: slot.post, duration })
              }
            />
            <Button
              size="sm"
              onClick={() => {
                const now = new Date();
                const rounded = Math.min(19 * 60, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30);
                setForm({
                  mode: "new",
                  date: isoDate(now),
                  time: `${String(Math.floor(rounded / 60)).padStart(2, "0")}:${String(rounded % 60).padStart(2, "0")}`,
                });
              }}
            >
              <CalendarPlus className="size-4" /> Запись
            </Button>
          </div>
        </div>
      </div>

      <p className="mb-1.5 text-[11px] text-muted sm:hidden">
        Календарь прокручивается вбок — смахните по нему, чтобы увидеть другие дни.
      </p>

      <div
        className={cn(
          "cal-scroll max-h-[calc(100dvh-240px)] overflow-auto rounded-xl2 border border-line bg-surface card-shadow",
          view === "day" && "max-w-[760px]"
        )}
      >
        <div>
          <div className="sticky top-0 z-30 flex border-b border-line bg-surface-hover">
            <div className="sticky left-0 z-10 w-[80px] shrink-0 bg-surface-hover" />
            <div className="grid flex-1" style={{ gridTemplateColumns: dayCols }}>
            {days.map((d) => {
              const isToday = isoDate(d) === isoDate(new Date());
              const dayList = bookings.filter((b) => b.start_at.slice(0, 10) === isoDate(d));
              const p1 = dayList.filter((b) => b.post === 1).length;
              const p2 = dayList.filter((b) => b.post === 2).length;
              return (
                <div key={isoDate(d)} className="border-l border-line px-1.5 py-2">
                  <p className="text-center text-[10.5px] uppercase tracking-wide text-muted">
                    {WEEKDAYS[(d.getDay() + 6) % 7]}
                  </p>
                  <p className={cn("text-center text-[14px] font-semibold", isToday && "text-brand")}>
                    {d.getDate()}
                  </p>
                  <div className="mt-1 grid grid-cols-2 gap-0.5 border-t border-line/70 pt-1">
                    <p className="text-center text-[9px] text-muted">
                      Пост 1{p1 ? ` · ${p1}` : ""}
                    </p>
                    <p className="text-center text-[9px] text-muted">
                      Пост 2{p2 ? ` · ${p2}` : ""}
                    </p>
                  </div>
                </div>
              );
            })}
            </div>
          </div>

          <div className="flex" style={{ height: gridH }}>
            <div className="relative sticky left-0 z-20 w-[80px] shrink-0 bg-surface">
              {slots.map((m) => (
                <div
                  key={m}
                  className={cn(
                    "absolute right-2 -translate-y-1/2 text-[10px] tabular-nums",
                    m % 60 === 0 ? "font-medium text-muted" : "text-muted-soft"
                  )}
                  style={{ top: ((m - startMin) / 30) * SLOT_H, minWidth: "60px" }}
                >
                  {String(Math.floor(m / 60)).padStart(2, "0")}:{m % 60 === 0 ? "00" : "30"}
                </div>
              ))}
            </div>

            <div className="relative grid flex-1" style={{ gridTemplateColumns: dayCols }}>
            {days.map((d, di) => {
              const dayIso = isoDate(d);
              const list = bookings.filter((b) => b.start_at.slice(0, 10) === dayIso);
              // Если второй пост в это время свободен — запись занимает всю ширину дня,
              // иначе текст в двух узких дорожках не прочитать.
              const otherLaneBusy = (b: (typeof list)[number]) => {
                const s = minutesOf(b.start_at);
                const e = s + b.duration;
                const lane = b.post === 2 ? 1 : 0;
                return list.some((o) => {
                  if (o.id === b.id) return false;
                  if ((o.post === 2 ? 1 : 0) === lane) return false;
                  const os = minutesOf(o.start_at);
                  return os < e && os + o.duration > s;
                });
              };
              return (
                <div key={dayIso} className="relative border-l border-line">
                  {slots.map((m) => {
                    const hh = String(Math.floor(m / 60)).padStart(2, "0");
                    const mm = String(m % 60).padStart(2, "0");
                    return (
                      <button
                        key={m}
                        type="button"
                        className={cn(
                          "block h-[48px] w-full border-b border-line/60 transition-colors hover:bg-brand-soft/40",
                          m % 60 === 0 && "border-line"
                        )}
                        onClick={(e) => {
                          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                          const lane = e.clientX - rect.left > rect.width / 2 ? 2 : 1;
                          setForm({ mode: "new", date: dayIso, time: `${hh}:${mm}`, post: lane });
                        }}
                        aria-label={`Создать запись ${fmtDate(dayIso)} ${hh}:${mm}`}
                      />
                    );
                  })}

                  {/* разделитель постов */}
                  <div className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-dashed border-line-strong" />

                  {/* Линии окончания записи: идут от колонки к шкале часов. */}
                  {list.map((b) => {
                    const end = minutesOf(b.start_at) + b.duration;
                    if (end <= startMin || end > endMin) return null;
                    const color = masterColor(b.master_color);
                    return (
                      <div
                        key={`end-${b.id}`}
                        className="pointer-events-none absolute inset-x-0 z-[4]"
                        style={{ top: ((end - startMin) / 30) * SLOT_H }}
                      >
                        <div className="h-px w-full border-t border-dashed" style={{ borderColor: color + "73" }} />
                        <span
                          className="absolute -top-[1.5px] left-0 h-[3px] w-[6px] rounded-r-[2px]"
                          style={{ background: color + "b3" }}
                        />
                      </div>
                    );
                  })}

                  {list.map((b) => {
                    const top = ((minutesOf(b.start_at) - startMin) / 30) * SLOT_H;
                    const h = Math.max(30, (b.duration / 30) * SLOT_H - 3);
                    const lane = b.post === 2 ? 1 : 0;
                    const full = !otherLaneBusy(b);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setForm({ mode: "edit", booking: b })}
                        onMouseEnter={(e) => setHover({ b, x: e.clientX, y: e.clientY })}
                        onMouseLeave={() => setHover(null)}
                        className="group absolute flex flex-col items-stretch justify-start overflow-hidden rounded-lg border bg-surface px-1.5 py-1 text-left shadow-sm transition hover:border-brand/40 hover:shadow-md"
                        style={{
                          top: top + 1,
                          height: h,
                          left: full ? "2px" : `calc(${lane * 50}% + 2px)`,
                          width: full ? "calc(100% - 4px)" : "calc(50% - 4px)",
                          borderLeftWidth: 3,
                          borderLeftColor: masterColor(b.master_color),
                          zIndex: 5 + di,
                        }}
                      >
                        <p className="truncate text-[11px] font-semibold leading-tight">
                          {b.start_at.slice(11, 16)} {b.client_name || "Клиент"}
                        </p>
                        {h > 36 ? (
                          <p className="truncate text-[10.5px] leading-tight text-muted">
                            {b.make || b.service_name || b.plate || "без услуги"}
                          </p>
                        ) : null}
                        {h > 60 ? (
                          <p className="mt-0.5 flex items-center gap-1 truncate text-[9.5px] text-muted">
                            {b.plate ? <span className="truncate font-mono">{b.plate}</span> : null}
                            {b.master_name ? <span className="truncate">· {b.master_name.split(" ")[0]}</span> : null}
                          </p>
                        ) : null}
                        {h > 84 && b.works && b.works.length > 0 ? (
                          <p className="mt-0.5 truncate text-[9.5px] text-brand">
                            {b.works.filter((w) => w.done).length}/{b.works.length} работ
                          </p>
                        ) : null}
                        {h > 45 ? (
                          <p className="mt-auto truncate border-t border-line/70 pt-0.5 text-[9.5px] tabular-nums text-muted">
                            до {endTime(b.start_at, b.duration)}
                          </p>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2 text-[11px] text-muted">
        <span>
          Два поста на день: клик по левой половине дня — пост 1, по правой — пост 2. Пунктирная
          линия и подпись «до 10:10» показывают время окончания, свободные посты занимает запись
          целиком. Наведите на запись, чтобы увидеть работы.
        </span>
        <div className="flex items-center gap-2">
          {masters.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: m.color }} />
              {m.name}
            </span>
          ))}
        </div>
      </div>

      {hover ? (
        <div
          className="pointer-events-none fixed z-[70] hidden w-[340px] rounded-xl border border-line bg-surface p-3.5 text-[12px] shadow-xl sm:block"
          style={{
            left: Math.max(8, Math.min(hover.x + 14, window.innerWidth - 356)),
            top: Math.max(8, Math.min(hover.y + 14, window.innerHeight - 380)),
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[13px] font-semibold">
                {hover.b.start_at.slice(11, 16)}–{endTime(hover.b.start_at, hover.b.duration)}
              </p>
              <p className="text-[11.5px] text-muted">
                Пост {hover.b.post} · {hover.b.master_name || "мастер не выбран"}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[10.5px] font-medium text-brand">
              {BOOKING_STATUSES[hover.b.status as keyof typeof BOOKING_STATUSES]?.label || hover.b.status}
            </span>
          </div>

          <div className="mt-2.5 space-y-0.5">
            <p className="font-medium">{hover.b.client_name || "Клиент"}</p>
            {hover.b.client_phone ? <p className="text-muted">{fmtPhone(hover.b.client_phone)}</p> : null}
            <p className="text-muted">
              {[hover.b.make, hover.b.model].filter(Boolean).join(" ") || "Автомобиль не указан"}
              {hover.b.plate ? <span className="font-mono"> · {hover.b.plate}</span> : null}
            </p>
          </div>

          <div className="mt-2.5 rounded-lg bg-surface-hover px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] uppercase tracking-wide text-muted">
                Работы{ hover.b.order_number ? ` · наряд ${hover.b.order_number}` : "" }
              </p>
              {hover.b.works && hover.b.works.length > 0 ? (
                <p className="text-[10px] text-muted">
                  {hover.b.works.filter((w) => w.done).length}/{hover.b.works.length}
                </p>
              ) : null}
            </div>

            {hover.b.works && hover.b.works.length > 0 ? (
              <>
                <ul className="mt-1.5 space-y-1">
                  {hover.b.works.slice(0, 6).map((w, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      {w.done ? (
                        <CheckCircle2 className="mt-px size-3.5 shrink-0 text-success-bright" />
                      ) : (
                        <Circle className="mt-px size-3.5 shrink-0 text-muted-soft" />
                      )}
                      <span className={cn("min-w-0 flex-1 text-[11.5px]", w.done && "text-muted line-through")}>
                        {w.name}
                        {w.qty !== 1 ? <span className="text-muted"> · {w.qty}</span> : null}
                      </span>
                    </li>
                  ))}
                  {hover.b.works.length > 6 ? (
                    <li className="pl-5 text-[10.5px] text-muted">
                      и ещё {hover.b.works.length - 6}
                    </li>
                  ) : null}
                </ul>
                <p className="mt-1.5 text-[10.5px] text-brand">
                  Нажмите запись, чтобы открыть и перейти в наряд
                </p>
              </>
            ) : (
              <>
                <p className="mt-0.5 text-[12px]">{hover.b.service_name || "Работы не выбраны"}</p>
                {hover.b.service_price ? (
                  <p className="text-[11px] text-muted">Фикс-цена: {money(hover.b.service_price)}</p>
                ) : null}
                <p className="mt-1 text-[10.5px] text-muted">Наряд ещё не создан</p>
              </>
            )}

            <p className="mt-1.5 border-t border-line/70 pt-1 text-[11px] text-muted">
              Длительность: {hover.b.duration} мин
            </p>
          </div>

          {hover.b.comment ? (
            <p className="mt-2 text-[11px] text-muted">«{hover.b.comment}»</p>
          ) : null}
          <p className="mt-2 text-[10.5px] text-brand">Нажмите, чтобы изменить запись</p>
        </div>
      ) : null}

      <BookingDialog
        key={form ? (form.mode === "edit" ? `edit-${form.booking.id}` : `new-${form.date}-${form.time}-${form.post ?? 1}`) : "closed"}
        form={form}
        onClose={() => setForm(null)}
        masters={masters}
        services={services}
        clients={clients}
        onSaved={() => {
          setForm(null);
          router.refresh();
        }}
      />
    </>
  );
}

export function BookingDialog({
  form,
  onClose,
  masters,
  services,
  clients,
  onSaved,
}: {
  form: FormState | null;
  onClose: () => void;
  masters: { id: number; name: string; color: string }[];
  services: { id: number; name: string; price: number; duration: number; category: string; subcategory: string }[];
  clients: ClientOption[];
  onSaved: () => void;
}) {
  const booking = form?.mode === "edit" ? form.booking : null;
  const [clientId, setClientId] = useState<string>(
    booking?.client_id ? String(booking.client_id) : ""
  );
  const [serviceId, setServiceId] = useState<string>(
    booking?.service_id ? String(booking.service_id) : ""
  );
  const [duration, setDuration] = useState<number>(
    booking?.duration ?? (form?.mode === "new" ? form.duration : undefined) ?? 60
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const open = Boolean(form);
  const selectedClient = clients.find((c) => String(c.id) === clientId);
  const defaultDate = form ? (form.mode === "new" ? form.date : form.booking.start_at.slice(0, 10)) : "";
  const defaultTime = form ? (form.mode === "new" ? form.time : form.booking.start_at.slice(11, 16)) : "";

  function onSubmit(formData: FormData) {
    start(async () => {
      const res = booking ? await updateBooking(booking.id, formData) : await createBooking(formData);
      if (!res.ok) {
        setError(res.error || "Не сохранилось");
        return;
      }
      setError(null);
      toast.success(booking ? "Запись обновлена" : "Запись создана");
      onSaved();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      {form ? (
        <DialogContent
          title={booking ? "Запись" : "Новая запись"}
          description={
            booking
              ? `${fmtDate(booking.start_at)} · ${booking.start_at.slice(11, 16)} · ${booking.master_name || ""}`
              : "Клиент, услуга и мастер — запись появится в календаре."
          }
          wide
        >
          <form action={onSubmit} key={form.mode === "edit" ? booking?.id : `${defaultDate}-${defaultTime}`} className="space-y-4">
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
              <Field label="Клиент">
                <ClientPicker clients={clients} value={clientId} onChange={setClientId} />
              </Field>
              <Field label="Автомобиль">
                <Select name="vehicle_id" defaultValue={booking?.vehicle_id ?? ""} key={clientId}>
                  <option value="">Без автомобиля</option>
                  {(selectedClient?.cars ?? []).map((car) => (
                    <option key={car.id} value={car.id}>
                      {car.plate} {[car.make, car.model].filter(Boolean).join(" ")}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
              <Field label="Мастер">
                <Select name="master_id" defaultValue={booking?.master_id ?? masters[0]?.id} required>
                  {masters.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Пост" hint="На день два поста">
                <Select
                  name="post"
                  defaultValue={booking?.post ?? (form?.mode === "new" ? form.post ?? 1 : 1)}
                >
                  <option value={1}>Пост 1</option>
                  <option value={2}>Пост 2</option>
                </Select>
              </Field>
              <Field label="Услуга">
                <Select
                  name="service_id"
                  value={serviceId}
                  onChange={(e) => {
                    setServiceId(e.target.value);
                    const s = services.find((s) => String(s.id) === e.target.value);
                    if (s) setDuration(s.duration);
                  }}
                >
                  <option value="">Без услуги</option>
                  {groupServices(services).map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.items.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} · {s.price.toLocaleString("ru-RU")} ₽
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
              <Field label="Дата">
                <Input type="date" name="date" defaultValue={defaultDate} required />
              </Field>
              <Field label="Начало">
                <Input type="time" name="time" defaultValue={defaultTime} step={900} required />
              </Field>
              <Field label="Длительность, мин">
                <Input
                  name="duration"
                  type="number"
                  min={5}
                  max={600}
                  step={5}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value) || 30)}
                  required
                />
              </Field>
            </div>

            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
              <Field label="Статус">
                <Select name="status" defaultValue={booking?.status ?? "new"}>
                  {Object.entries(BOOKING_STATUSES).map(([v, s]) => (
                    <option key={v} value={v}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Комментарий">
                <Input name="comment" defaultValue={booking?.comment ?? ""} placeholder="Пожелания клиента" />
              </Field>
            </div>

            {booking ? (
              <>
                {booking.works && booking.works.length > 0 ? (
                  <div className="rounded-xl border border-line bg-surface p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10.5px] uppercase tracking-wide text-muted">
                        Работы по наряду {booking.order_number ? `№ ${booking.order_number}` : ""}
                      </p>
                      <Link
                        href={`/orders/${booking.order_id}`}
                        className="text-[11px] text-brand hover:underline"
                      >
                        Открыть наряд
                      </Link>
                    </div>
                    <ul className="mt-1.5 space-y-1">
                      {booking.works.map((w, i) => (
                        <li key={i} className="flex items-center gap-1.5 text-[12px]">
                          {w.done ? (
                            <CheckCircle2 className="size-3.5 shrink-0 text-success-bright" />
                          ) : (
                            <Circle className="size-3.5 shrink-0 text-muted-soft" />
                          )}
                          <span className={cn("truncate", w.done && "text-muted line-through")}>
                            {w.name}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-hover p-3 text-[12px] text-muted">
                    <Clock className="size-3.5" />
                    Источник:{" "}
                    {booking.source === "max"
                      ? "MAX-бот"
                      : booking.source === "online"
                        ? "Онлайн"
                        : booking.source === "phone"
                          ? "Телефон"
                          : "Вручную"}
                    {booking.plate ? <span className="font-mono text-ink">· {booking.plate}</span> : null}
                    {booking.service_name ? <span>· {booking.service_name}</span> : null}
                  </div>
                )}
              </>
            ) : null}

            {error ? (
              <p role="alert" className="form-error">{error}</p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex gap-1">
                {booking ? (
                  <>
                    <Button
                      type="button"
                      variant="soft"
                      size="sm"
                      disabled={pending}
                      onClick={() => start(async () => { await bookingToOrder(booking.id); })}
                    >
                      <ClipboardPlus className="size-4" /> В наряд
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={pending}
                      onClick={() => {
                        start(async () => {
                          const res = await deleteBooking(booking.id);
                          if (!res.ok) return setError(res.error || "Не удалилось");
                          toast.success("Запись удалена");
                          onSaved();
                          router.refresh();
                        });
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={onClose}>
                  Отмена
                </Button>
                <Button type="submit" disabled={pending}>
                  <Check className="size-4" />
                  {pending ? "Сохраняем…" : booking ? "Сохранить" : "Создать"}
                </Button>
              </div>
            </div>
          </form>

          {booking ? (
            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
              {Object.entries(BOOKING_STATUSES).map(([v, s]) => (
                <QuickStatus key={v} id={booking.id} status={v} label={s.label} current={booking.status} />
              ))}
            </div>
          ) : null}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function QuickStatus({
  id,
  status,
  label,
  current,
}: {
  id: number;
  status: string;
  label: string;
  current: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant={current === status ? "soft" : "ghost"}
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await setBookingStatus(id, status);
          if (!res.ok) {
            toast.error(res.error || "Не получилось");
            return;
          }
          toast.success(`Статус: ${label}`);
          router.refresh();
        })
      }
    >
      {label}
    </Button>
  );
}
