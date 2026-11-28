import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Car, CalendarPlus, ClipboardPlus, Phone, Mail, Gauge, QrCode } from "lucide-react";
import { clientBookings, clientVehicles, getClient, listOrders } from "@/lib/queries";
import { currentUser } from "@/lib/auth";
import { fmtDateTime, fmtDate } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { EditClientButton } from "@/components/clients/client-dialog";
import { CabinetLinkButton } from "@/components/clients/cabinet-link";
import { FavoriteButton } from "@/components/clients/favorite-button";
import { VehicleDialog } from "@/components/clients/vehicle-dialog";
import { DeleteClientButton } from "@/components/clients/delete-client";
import { OrderStatusBadge, BookingStatusBadge } from "@/components/status";
import { Empty } from "@/components/empty";

export const dynamic = "force-dynamic";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const client = getClient(Number(id));
  if (!client) notFound();

  const cars = clientVehicles(client.id);
  const orders = listOrders({ clientId: client.id, limit: 50 });
  const bookings = clientBookings(client.id);
  const user = await currentUser();
  const upcoming = bookings.filter((b) => b.start_at >= new Date().toISOString().slice(0, 16).replace("T", " "));
  const firstCar = cars[0];

  return (
    <div className="space-y-5">
      <Link
        href="/clients"
        className="inline-flex items-center gap-1.5 text-[12.5px] text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Все клиенты
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <Avatar name={client.name} size={48} color="#5b5bd6" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.03em]">{client.name}</h1>
              {client.kind === "company" ? <Badge tone="violet">Организация</Badge> : null}
            </div>
            {client.kind === "company" ? (
              <p className="mt-1 text-[12px] text-muted">
                {[
                  client.inn ? `ИНН ${client.inn}` : "",
                  client.kpp ? `КПП ${client.kpp}` : "",
                  client.ogrn ? `ОГРН ${client.ogrn}` : "",
                  client.legal_address || "",
                  client.contact_name ? `контакт: ${client.contact_name}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            <div className="mt-1 flex flex-wrap items-center gap-3 text-[12.5px] text-muted">
              <a href={`tel:+7${client.phone}`} className="inline-flex items-center gap-1 hover:text-ink">
                <Phone className="size-3.5" /> {fmtPhone(client.phone)}
              </a>
              {client.email ? (
                <a href={`mailto:${client.email}`} className="inline-flex items-center gap-1 hover:text-ink">
                  <Mail className="size-3.5" /> {client.email}
                </a>
              ) : null}
              <span>В базе с {fmtDate(client.created_at)}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FavoriteButton id={client.id} favorite={Boolean(client.favorite)} withLabel />
          <CabinetLinkButton id={client.id} />
          <Button asChild variant="secondary" size="sm" title="Печатный QR для привязки клиента к MAX">
            <Link href={`/print/client-qr/${client.id}`} target="_blank">
              <QrCode className="size-4" />
              <span className="hidden sm:inline">QR в MAX</span>
            </Link>
          </Button>
          <EditClientButton client={client} />
          <Button asChild variant="secondary" size="sm">
            <Link href={`/bookings?new=1&client=${client.id}`}>
              <CalendarPlus className="size-4" /> Записать
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link href={`/orders/new?client=${client.id}`}>
              <ClipboardPlus className="size-4" /> Наряд
            </Link>
          </Button>
          {user?.role === "admin" ? <DeleteClientButton id={client.id} name={client.name} /> : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <div className="flex items-center justify-between p-5 pb-3">
              <h2 className="text-[15px] font-semibold">Автомобили</h2>
              <VehicleDialog clientId={client.id} />
            </div>
            {cars.length === 0 ? (
              <Empty title="Автомобилей нет" hint="Добавьте машину, чтобы оформлять наряды." />
            ) : (
              <div className="grid gap-3 p-5 pt-2 grid-cols-1 sm:grid-cols-2">
                {cars.map((car) => (
                  <div key={car.id} className="rounded-xl border border-line bg-surface-hover p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[14px] font-semibold tracking-wide">{car.plate}</p>
                        <p className="mt-1 text-[12.5px] text-muted">
                          {[car.make, car.model].filter(Boolean).join(" ") || "—"}
                          {car.year ? `, ${car.year}` : ""}
                        </p>
                      </div>
                      <VehicleDialog clientId={client.id} vehicle={car} />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
                      {car.mileage ? (
                        <span className="inline-flex items-center gap-1">
                          <Gauge className="size-3.5" /> {car.mileage.toLocaleString("ru-RU")} км
                        </span>
                      ) : null}
                      {car.vin ? <span className="font-mono">{car.vin}</span> : null}
                    </div>
                    {car.note ? <p className="mt-2 text-[11.5px] text-muted">{car.note}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <div className="p-5 pb-3">
              <h2 className="text-[15px] font-semibold">История работ</h2>
              <p className="text-[12.5px] text-muted">Наряды и оплаты клиента</p>
            </div>
            {orders.length === 0 ? (
              <Empty title="Работ ещё не было" hint="Создайте первый заказ-наряд." />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <th>Наряд</th>
                    <th>Дата</th>
                    <th>Авто</th>
                    <th>Статус</th>
                    <th className="text-right">Сумма</th>
                    <th className="text-right">Оплачено</th>
                  </tr>
                </THead>
                <TBody>
                  {orders.map((o) => (
                    <Row key={o.id}>
                      <td>
                        <Link href={`/orders/${o.id}`} className="font-mono text-[12px] font-medium hover:text-brand">
                          {o.number}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap text-[12.5px] text-muted">{fmtDate(o.created_at)}</td>
                      <td className="font-mono text-[11.5px]">{o.plate || "—"}</td>
                      <td><OrderStatusBadge status={o.status} /></td>
                      <td className="text-right tabular-nums">{money(o.total)}</td>
                      <td className="text-right tabular-nums">{money(o.paid)}</td>
                    </Row>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Сводка</h2>
            <dl className="mt-3 space-y-3 text-[13px]">
              <div className="flex items-center justify-between">
                <dt className="text-muted">Тип</dt>
                <dd className="font-medium">{client.kind === "company" ? "Организация" : "Физлицо"}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">Визитов</dt>
                <dd className="font-medium tabular-nums">{client.orders_count}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">Всего оплачено</dt>
                <dd className="font-medium tabular-nums">{money(client.total_paid)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">Автомобилей</dt>
                <dd className="font-medium tabular-nums">{cars.length}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">Последний визит</dt>
                <dd className="font-medium">{client.last_visit ? fmtDate(client.last_visit) : "—"}</dd>
              </div>
            </dl>
            {client.note ? (
              <div className="mt-4 rounded-xl bg-surface-hover p-3 text-[12.5px] text-muted">{client.note}</div>
            ) : null}
          </Card>

          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Записи</h2>
              <CalendarPlus className="size-4 text-muted" />
            </div>
            {bookings.length === 0 ? (
              <p className="text-[12.5px] text-muted">Записей нет</p>
            ) : (
              <div className="space-y-2.5">
                {bookings.slice(0, 5).map((b) => (
                  <div key={b.id} className="rounded-lg border border-line px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12.5px] font-medium">{fmtDateTime(b.start_at)}</p>
                      <BookingStatusBadge status={b.status} />
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {b.service_name || "Без услуги"} · {b.plate || "—"}
                    </p>
                  </div>
                ))}
                {upcoming.length > 0 ? (
                  <Badge tone="blue">{upcoming.length} впереди</Badge>
                ) : null}
              </div>
            )}
          </Card>

          {firstCar ? (
            <Card className="flex items-center gap-3 p-5 text-[12.5px] text-muted">
              <Car className="size-4" />
              Основной автомобиль: <span className="font-mono text-ink">{firstCar.plate}</span>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
