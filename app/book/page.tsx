import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, CheckCircle2, Clock, MapPin, Phone, Wrench } from "lucide-react";
import { submitOnlineBooking } from "./actions";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { readSettings } from "@/lib/settings";
import { addDays, fmtDayLong, isoDate } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import { nextFreeHint, onlineServices, serviceById, slotsForDate } from "@/lib/online-booking";
import { cabinetByToken } from "@/lib/cabinet";

export const dynamic = "force-dynamic";

/**
 * Публичная карточка записи. Индексируется, когда онлайн-запись включена:
 * ссылку на неё ставят в карточке Яндекс Бизнеса, а schema.org помогает
 * поисковикам показать кнопку записи.
 */
export async function generateMetadata(): Promise<Metadata> {
  const s = readSettings(["org_name", "org_address", "org_city", "org_phone", "online_booking", "public_url"]);
  const where = [s.org_city, s.org_address].filter(Boolean).join(", ");
  const title = `Онлайн-запись — ${s.org_name}`;
  const description = `Записаться в ${s.org_name}${where ? ` (${where})` : ""} онлайн: свободные окна, стоимость и время визита.`;
  const base = s.public_url.replace(/\/+$/, "");
  const enabled = s.online_booking !== "0";
  return {
    title,
    description,
    robots: enabled ? { index: true, follow: true } : { index: false, follow: false },
    ...(base ? { alternates: { canonical: `${base}/book` } } : {}),
    openGraph: {
      title,
      description,
      type: "website",
      ...(base ? { url: `${base}/book` } : {}),
    },
  };
}

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

export default async function BookPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const s = readSettings([
    "org_name",
    "org_phone",
    "org_address",
    "org_city",
    "work_start",
    "work_end",
    "default_duration",
    "public_url",
    "org_maps_url",
    "online_booking",
  ]);

  // Разметка для поиска и Яндекс Карт: организация + действие «записаться».
  const base = s.public_url.replace(/\/+$/, "");
  const ld = {
    "@context": "https://schema.org",
    "@type": "AutoRepair",
    name: s.org_name,
    ...(s.org_phone ? { telephone: s.org_phone } : {}),
    ...(s.org_city || s.org_address
      ? {
          address: {
            "@type": "PostalAddress",
            ...(s.org_city ? { addressLocality: s.org_city } : {}),
            ...(s.org_address ? { streetAddress: s.org_address } : {}),
            addressCountry: "RU",
          },
        }
      : {}),
    ...(s.work_start && s.work_end
      ? {
          openingHoursSpecification: [
            {
              "@type": "OpeningHoursSpecification",
              dayOfWeek: [
                "Monday",
                "Tuesday",
                "Wednesday",
                "Thursday",
                "Friday",
                "Saturday",
                "Sunday",
              ],
              opens: s.work_start,
              closes: s.work_end,
            },
          ],
        }
      : {}),
    ...(s.org_maps_url ? { hasMap: s.org_maps_url } : {}),
    ...(base ? { url: `${base}/book` } : {}),
    potentialAction: {
      "@type": "ReserveAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: base ? `${base}/book` : "/book",
        inLanguage: "ru-RU",
        actionPlatform: [
          "http://schema.org/DesktopWebPlatform",
          "http://schema.org/MobileWebPlatform",
        ],
      },
      result: { "@type": "Reservation", name: `Запись в ${s.org_name}` },
    },
  };
  const ldJson = JSON.stringify(ld).replace(/</g, "\\u003c");

  const services = onlineServices();
  const serviceId = Number(one(sp.service)) || null;
  const service = serviceById(serviceId);
  const duration = service?.duration || Number(s.default_duration) || 60;

  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => isoDate(addDays(today, i)));
  const date = days.includes(one(sp.date)) ? one(sp.date) : days[0];
  const slots = service ? slotsForDate(date, duration) : [];
  const hint = service && slots.length === 0 ? nextFreeHint(duration) : "";
  const time = /^\d{2}:\d{2}$/.test(one(sp.time)) ? one(sp.time) : null;
  const ok = one(sp.ok) === "1";
  const error = one(sp.error);

  // Токен кабинета: валидный — подставляем данные клиента и его автомобили.
  const token = one(sp.token).slice(0, 80);
  const cabinet = token ? cabinetByToken(token) : null;
  const cars = cabinet?.cars ?? [];
  /** Ссылка внутри страницы записи с сохранением токена. */
  const go = (params: Record<string, string | undefined> = {}) => {
    const q = new URLSearchParams();
    if (cabinet) q.set("token", token);
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    const str = q.toString();
    return str ? `/book?${str}` : "/book";
  };

  return (
    <div className="min-h-screen bg-bg">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson }} />
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-4">
          <span className="grid size-10 place-items-center rounded-xl bg-brand text-white">
            <Wrench className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold tracking-tight">{s.org_name}</p>
            <p className="text-[12px] text-muted">
              Онлайн-запись · {s.work_start}–{s.work_end}
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6">
        {ok ? (
          <section className="rounded-xl2 border border-success-line bg-surface p-6 card-shadow">
            <div className="flex items-center gap-2 text-success">
              <CheckCircle2 className="size-5" />
              <h1 className="text-[20px] font-semibold tracking-[-0.02em]">Заявка принята</h1>
            </div>
            <p className="mt-2 text-[13.5px] text-muted">
              {one(sp.date) && one(sp.time)
                ? `${fmtDayLong(one(sp.date))}, ${one(sp.time)} — ${one(sp.name) || service?.name || "ремонт"}.`
                : "Мы получили вашу заявку."}
            </p>
            <p className="mt-3 rounded-xl bg-success-soft px-3 py-2.5 text-[12.5px] text-success">
              Администратор подтвердит запись звонком. Если планы изменились — позвоните нам.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {s.org_phone ? (
                <Button asChild variant="secondary">
                  <a href={`tel:${s.org_phone.replace(/[^\d+]/g, "")}`}>
                    <Phone className="size-4" /> {fmtPhone(s.org_phone)}
                  </a>
                </Button>
              ) : null}
              <Button asChild variant="ghost">
                <Link href={go()}>Записаться ещё раз</Link>
              </Button>
            </div>
          </section>
        ) : (
          <>
            <div>
              <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.03em]">
                Записаться на ремонт
              </h1>
              <p className="mt-1 text-[13px] text-muted">
                Выберите работу, день и время. Свободные окна показаны по часам работы сервиса.
              </p>
            </div>

            {error ? (
              <p role="alert" className="form-error">
                {error}
              </p>
            ) : null}

            <section className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <span className="grid size-6 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">
                  1
                </span>
                Что нужно сделать
              </h2>

              {service ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/30 bg-brand-soft/40 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-medium">{service.name}</p>
                    <p className="text-[11.5px] text-muted">
                      {[service.category, `${service.duration} мин`, money(service.price)]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <Link
                    href={go()}
                    className="focus-ring rounded-lg text-[12px] font-medium text-brand hover:underline"
                  >
                    Изменить
                  </Link>
                </div>
              ) : (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {services.slice(0, 12).map((x) => (
                    <Link
                      key={x.id}
                      href={go({ service: String(x.id) })}
                      className="focus-ring flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-[13px] transition-colors hover:border-brand/40 hover:bg-surface-hover"
                    >
                      <span className="min-w-0 truncate">{x.name}</span>
                      <span className="shrink-0 text-[11.5px] tabular-nums text-muted">
                        {money(x.price)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {service ? (
              <section className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                  <span className="grid size-6 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">
                    2
                  </span>
                  День и время
                </h2>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {days.map((d) => {
                    const active = d === date;
                    return (
                      <Link
                        key={d}
                        href={go({ service: String(service.id), date: d })}
                        className={
                          "focus-ring rounded-xl border px-3 py-1.5 text-[12.5px] transition-colors " +
                          (active
                            ? "border-brand bg-brand-soft font-medium text-brand"
                            : "border-line bg-surface text-muted hover:border-brand/40 hover:text-ink")
                        }
                      >
                        {d === days[0] ? "Сегодня" : fmtDayLong(d).replace(/,/, "")}
                      </Link>
                    );
                  })}
                </div>

                <div className="mt-3">
                  {slots.length === 0 ? (
                    <p className="rounded-xl bg-warning-soft px-3 py-2.5 text-[12.5px] text-warning">
                      На этот день свободных окон нет. Выберите другой день или позвоните —
                      подберём время вручную.{hint ? ` ${hint}` : ""}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {slots.map((slot) => (
                        <Link
                          key={slot.time}
                          href={go({ service: String(service.id), date, time: slot.time })}
                          className={
                            "focus-ring inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] tabular-nums transition-colors " +
                            (slot.time === time
                              ? "border-brand bg-brand font-medium text-white"
                              : "border-line bg-surface hover:border-brand/40 hover:bg-surface-hover")
                          }
                        >
                          <Clock className="size-3.5 opacity-70" />
                          {slot.time}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            ) : null}

            {service && time ? (
              <section className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                  <span className="grid size-6 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">
                    3
                  </span>
                  Ваши данные
                </h2>
                <p className="mt-1 text-[12px] text-muted">
                  {fmtDayLong(date)}, {time} · {service.name} · {duration} мин
                </p>

                <form action={submitOnlineBooking} className="mt-4 space-y-3">
                  <input type="hidden" name="service_id" value={service.id} />
                  <input type="hidden" name="date" value={date} />
                  <input type="hidden" name="time" value={time} />
                  {cabinet ? <input type="hidden" name="token" value={token} /> : null}
                  {/* ловушка для ботов: люди это поле не видят */}
                  <input
                    type="text"
                    name="company"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    className="hidden"
                  />

                  {cabinet ? (
                    <p className="rounded-xl bg-brand-soft/50 px-3 py-2 text-[12px] text-brand">
                      Вы из личного кабинета — имя, телефон и машины подставили сами.
                    </p>
                  ) : null}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="name">Имя</Label>
                      <Input
                        id="name"
                        name="name"
                        required
                        autoComplete="name"
                        placeholder="Как к вам обращаться"
                        defaultValue={cabinet?.client.name ?? ""}
                      />
                    </div>
                    <div>
                      <Label htmlFor="phone">Телефон</Label>
                      <Input
                        id="phone"
                        name="phone"
                        required
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="+7 900 000-00-00"
                        defaultValue={cabinet ? fmtPhone(cabinet.client.phone) : ""}
                      />
                    </div>
                  </div>

                  {cars.length > 0 ? (
                    <div>
                      <Label htmlFor="vehicle_id">Ваш автомобиль</Label>
                      <Select id="vehicle_id" name="vehicle_id" defaultValue={String(cars[0].id)}>
                        {cars.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.plate}
                            {[c.make, c.model, c.year ? String(c.year) : ""].filter(Boolean).join(" ")
                              ? ` · ${[c.make, c.model, c.year].filter(Boolean).join(" ")}`
                              : ""}
                          </option>
                        ))}
                        <option value="">Другой — введу данные вручную</option>
                      </Select>
                    </div>
                  ) : null}

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <Label htmlFor="plate">Номер</Label>
                      <Input
                        id="plate"
                        name="plate"
                        placeholder="А123ВС77"
                        autoComplete="off"
                        maxLength={12}
                      />
                    </div>
                    <div>
                      <Label htmlFor="make">Марка</Label>
                      <Input id="make" name="make" placeholder="Toyota" maxLength={40} autoComplete="off" />
                    </div>
                    <div>
                      <Label htmlFor="model">Модель</Label>
                      <Input id="model" name="model" placeholder="Camry" maxLength={40} autoComplete="off" />
                    </div>
                  </div>
                  {cars.length > 0 ? (
                    <p className="-mt-1 text-[11px] text-muted">
                      Номер, марка и модель — если вашего автомобиля нет в списке выше.
                    </p>
                  ) : null}

                  <div>
                    <Label htmlFor="comment">Комментарий (необязательно)</Label>
                    <Textarea
                      id="comment"
                      name="comment"
                      placeholder="Что беспокоит, какие работы нужны"
                      maxLength={400}
                    />
                  </div>

                  <Button type="submit" size="lg" className="w-full">
                    <CalendarDays className="size-4" /> Записаться
                  </Button>
                  <p className="text-center text-[11px] text-muted">
                    Нажимая «Записаться», вы соглашаетесь на обработку персональных данных.
                  </p>
                </form>
              </section>
            ) : null}
          </>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            {s.org_phone ? (
              <>
                <Phone className="size-3.5" />
                {fmtPhone(s.org_phone)}
              </>
            ) : null}
          </span>
          {s.org_maps_url ? (
            <a
              href={s.org_maps_url}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring inline-flex items-center gap-1.5 rounded transition-colors hover:text-ink"
            >
              <MapPin className="size-3.5" />
              {[s.org_city, s.org_address].filter(Boolean).join(", ") || "Мы в Яндекс Картах"}
            </a>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-3.5" />
              {[s.org_city, s.org_address].filter(Boolean).join(", ") || "адрес в настройках"}
            </span>
          )}
        </footer>
      </main>
    </div>
  );
}
