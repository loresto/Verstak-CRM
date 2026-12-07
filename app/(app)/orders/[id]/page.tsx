import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Camera, Car, ShieldCheck, User, Wrench, CalendarClock, Gauge, FileText, Printer, Stethoscope, ClipboardList } from "lucide-react";
import { getOrder, historyWorks, listClientOptions, listMasters, listParts, listServices } from "@/lib/queries";
import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import { DOC_TYPES } from "@/lib/constants";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { OrderStatusBadge } from "@/components/status";
import { OrderItems } from "@/components/orders/order-items";
import { OrderEditDialog } from "@/components/orders/order-edit";
import { DocsBar, OrderStatusBar, PayDialog, DeleteOrderButton } from "@/components/orders/order-actions";
import { PageHeader } from "@/components/page-header";
import { diagnosticStats, parseMarks } from "@/lib/diagnostics";
import { OrderPhotos, type OrderPhoto } from "@/components/orders/order-photos";
import { Acceptance, type AcceptanceData } from "@/components/orders/acceptance";
import { DefectApprovals } from "@/components/orders/defect-approvals";
import { SendApprovalButton } from "@/components/orders/send-approval";
import { PartsEta } from "@/components/orders/parts-eta";
import { QualityChecklist } from "@/components/orders/quality-checklist";
import { DamageMap, type Damage } from "@/components/orders/damage-map";
import { PayLink } from "@/components/orders/pay-link";
import { WarrantyButton } from "@/components/orders/warranty-button";
import { checklistDone } from "@/lib/checklist";
import { SectionNav, type SectionItem } from "@/components/section-nav";

export const dynamic = "force-dynamic";

/** Разделы карточки наряда — меню навигации вверху страницы. */
const ORDER_SECTIONS: SectionItem[] = [
  { id: "order", label: "Наряд" },
  { id: "items", label: "Работы" },
  { id: "defect", label: "Согласование" },
  { id: "photos", label: "Фото" },
  { id: "acceptance", label: "Приёмка" },
  { id: "damage", label: "Повреждения" },
  { id: "quality", label: "Выдача" },
  { id: "payment", label: "Оплата" },
  { id: "docs", label: "Документы" },
  { id: "diag", label: "Диагностика" },
  { id: "master", label: "Исполнитель" },
];

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = getOrder(Number(id));
  if (!order) notFound();

  const services = listServices(true);
  const parts = listParts(true);
  const clients = listClientOptions();
  const masters = listMasters();
  const user = await currentUser();
  const docs = sqlite
    .prepare("SELECT id, kind, number, total, created_at FROM documents WHERE order_id = ? ORDER BY id DESC")
    .all(order.id) as { id: number; kind: string; number: string; total: number; created_at: string }[];
  const diagRow = sqlite
    .prepare("SELECT marks, comment, updated_at FROM diagnostics WHERE order_id = ?")
    .get(order.id) as { marks: string; comment: string | null; updated_at: string } | undefined;
  const diag = diagnosticStats(parseMarks(diagRow?.marks));

  const photos = sqlite
    .prepare(
      `SELECT p.id, p.kind, p.created_at, u.name AS author FROM order_photos p
       LEFT JOIN users u ON u.id = p.created_by WHERE p.order_id = ? ORDER BY p.id`
    )
    .all(order.id) as { id: number; kind: string; created_at: string; author: string | null }[];
  const acceptanceRow = sqlite
    .prepare("SELECT acceptance FROM orders WHERE id = ?")
    .get(order.id) as { acceptance: string | null } | undefined;
  let acceptance: AcceptanceData | null = null;
  try {
    acceptance = acceptanceRow?.acceptance ? (JSON.parse(acceptanceRow.acceptance) as AcceptanceData) : null;
  } catch {
    acceptance = null;
  }

  const due = Math.max(0, order.total - order.paid);
  const checklist = checklistDone(order.id);
  const damages = sqlite
    .prepare("SELECT id, x, y, kind, note FROM order_damages WHERE order_id = ? ORDER BY id")
    .all(order.id) as Damage[];
  const payToken = (
    sqlite.prepare("SELECT pay_token FROM orders WHERE id = ?").get(order.id) as
      | { pay_token: string | null }
      | undefined
  )?.pay_token ?? null;
  // Мастер отмечает качество и повреждения только в своём наряде; оплату и гарантию ведёт приёмщик.
  const canEditOrder = Boolean(user) && (user!.role !== "master" || order.master_id === user!.id);
  const canManage = Boolean(user) && user!.role !== "master";

  return (
    <div className="space-y-5">
      <Link
        href="/orders"
        className="inline-flex items-center gap-1.5 text-[12.5px] text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Все наряды
      </Link>

      <PageHeader
        title={`Наряд ${order.number}`}
        subtitle={`${fmtDateTime(order.created_at)} · ${order.items_count} позиций`}
      >
        <OrderStatusBadge status={order.status} />
      </PageHeader>

      <OrderStatusBar orderId={order.id} status={order.status} />

      <SectionNav items={ORDER_SECTIONS} />

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card id="order" className="scroll-mt-[124px] p-5">
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
              <div className="flex items-start gap-3">
                <span className="grid size-9 place-items-center rounded-lg bg-brand-soft text-brand">
                  <User className="size-4" />
                </span>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted">Клиент</p>
                  {order.client_id ? (
                    <Link href={`/clients/${order.client_id}`} className="text-[14px] font-medium hover:text-brand">
                      {order.client_name || "—"}
                    </Link>
                  ) : (
                    <p className="text-[14px] font-medium">—</p>
                  )}
                  <p className="text-[12px] text-muted">{fmtPhone(order.client_phone)}</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="grid size-9 place-items-center rounded-lg bg-info-soft text-info">
                  <Car className="size-4" />
                </span>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted">Автомобиль</p>
                  <p className="font-mono text-[13.5px] font-medium">{order.plate || "—"}</p>
                  <p className="text-[12px] text-muted">
                    {[order.make, order.model].filter(Boolean).join(" ") || "не указан"}
                    {order.mileage ? ` · ${order.mileage.toLocaleString("ru-RU")} км` : ""}
                  </p>
                </div>
              </div>
            </div>

            {order.complaint ? (
              <div className="mt-4 rounded-xl bg-surface-hover px-3 py-2.5 text-[12.5px]">
                <span className="text-muted">Жалоба: </span>
                {order.complaint}
              </div>
            ) : null}
            {order.note ? (
              <div className="mt-2 rounded-xl bg-warning-soft px-3 py-2.5 text-[12.5px] text-warning">
                {order.note}
              </div>
            ) : null}

            <div className="mt-4 flex justify-end">
              <OrderEditDialog order={order} clients={clients} masters={masters} />
            </div>
          </Card>

          <Card id="items" className="scroll-mt-[124px] overflow-hidden">
            <div className="flex items-center justify-between border-b border-line p-4">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <Wrench className="size-4 text-muted" /> Работы и запчасти
              </h2>
              <span className="text-[11.5px] text-muted">Количество и цену можно править на месте</span>
            </div>
            <OrderItems
              orderId={order.id}
              items={order.items}
              services={services.map((s) => ({
                id: s.id,
                name: s.name,
                price: s.price,
                category: s.category,
                subcategory: s.subcategory,
              }))}
              parts={parts.map((p) => ({ id: p.id, name: p.name, price: p.price, cost: p.cost }))}
              subtotal={order.subtotal}
              discount={order.discount}
              total={order.total}
              paid={order.paid}
              suggestions={historyWorks(order.make, order.model)}
            />
          </Card>

          <Card id="defect" className="scroll-mt-[124px] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <ClipboardList className="size-4 text-muted" /> Дефектная ведомость
              </h2>
              <span className="text-[11.5px] text-muted">Согласование допработ с клиентом</span>
            </div>
            <div className="p-4">
              <DefectApprovals orderId={order.id} items={order.items} />
              <div className="mt-3"><SendApprovalButton orderId={order.id} /></div>
            </div>
          </Card>

          <Card id="photos" className="scroll-mt-[124px] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <Camera className="size-4 text-muted" /> Фото до и после
              </h2>
              <span className="text-[11.5px] text-muted">С телефона, прямо в наряд</span>
            </div>
            <div className="p-4">
              <OrderPhotos
                orderId={order.id}
                photos={photos.map<OrderPhoto>((p) => ({ ...p, url: `/api/photos/${p.id}` }))}
              />
            </div>
          </Card>

          <Card id="acceptance" className="scroll-mt-[124px] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <ShieldCheck className="size-4 text-muted" /> Приёмка автомобиля
              </h2>
              <span className="text-[11.5px] text-muted">Чек-лист при сдаче машины</span>
            </div>
            <div className="p-4">
              <Acceptance orderId={order.id} data={acceptance} />
            </div>
          </Card>

          <Card id="damage" className="scroll-mt-[124px] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <Car className="size-4 text-muted" /> Повреждения при приёмке
              </h2>
              <span className="text-[11.5px] text-muted">Схема кузова: нажмите на место</span>
            </div>
            <div className="p-4">
              <DamageMap orderId={order.id} damages={damages} canEdit={canEditOrder} />
            </div>
          </Card>

          <Card id="quality" className="scroll-mt-[124px] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <ShieldCheck className="size-4 text-muted" /> Контроль качества перед выдачей
              </h2>
              <span className="text-[11.5px] text-muted">Без чек-листа наряд не закрыть</span>
            </div>
            <div className="p-4">
              <QualityChecklist orderId={order.id} done={checklist} canEdit={canEditOrder} />
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card id="warranty" className="scroll-mt-[124px] p-5">
            <h2 className="text-[15px] font-semibold">Гарантия</h2>
            {order.warranty_of ? (
              <div className="mt-2 space-y-2">
                <p className="rounded-xl bg-info-soft px-3 py-2 text-[12.5px] text-info">
                  Это гарантийный случай.
                </p>
                {order.warranty_number ? (
                  <Link href={`/orders/${order.warranty_of}`} className="text-[12.5px] font-medium text-brand hover:underline">
                    Исходный наряд № {order.warranty_number}
                  </Link>
                ) : null}
              </div>
            ) : canManage ? (
              <div className="mt-2">
                <p className="mb-2 text-[11.5px] text-muted">
                  Клиент вернулся с той же неисправностью? Создайте повторный наряд по гарантии: те же работы,
                  цена 0 ₽.
                </p>
                <WarrantyButton orderId={order.id} />
              </div>
            ) : (
              <p className="mt-2 text-[12.5px] text-muted">Наряд без гарантийных работ.</p>
            )}
          </Card>

          <Card id="payment" className="scroll-mt-[124px] p-5">
            <h2 className="text-[15px] font-semibold">Оплата</h2>
            <div className="mt-3 space-y-2 text-[13px]">
              {order.discount > 0 ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-muted">Подытог</span>
                    <span className="tabular-nums text-muted">{money(order.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">
                      Скидка{order.discount_pct > 0 ? ` ${order.discount_pct}%` : ""}
                    </span>
                    <span className="tabular-nums text-warning">−{money(order.discount)}</span>
                  </div>
                </>
              ) : null}
              <div className="flex justify-between">
                <span className="text-muted">Итого</span>
                <span className="font-semibold tabular-nums">{money(order.total)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Оплачено</span>
                <span className="tabular-nums">{money(order.paid)}</span>
              </div>
              <div className="flex justify-between border-t border-line pt-2">
                <span className="text-muted">Осталось</span>
                <span className={due > 0 ? "font-semibold text-danger" : "font-semibold text-success"}>
                  {due > 0 ? money(due) : "оплачено"}
                </span>
              </div>
            </div>
            {due > 0 ? (
              <div className="mt-4">
                <PayDialog orderId={order.id} due={due} paid={order.paid} />
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-success-soft px-3 py-2 text-center text-[12px] text-success">
                Наряд оплачен полностью
              </p>
            )}
            {due > 0 ? (
              <PayLink orderId={order.id} token={payToken} claimedAt={order.pay_claimed_at} canEdit={canManage} />
            ) : null}
          </Card>

          <Card id="parts-eta" className="scroll-mt-[124px] p-4">
            <PartsEta orderId={order.id} value={order.parts_eta} />
          </Card>

          <Card id="docs" className="scroll-mt-[124px] p-5">
            <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold">
              <FileText className="size-4 text-muted" /> Документы
            </h2>
            <DocsBar orderId={order.id} />
            {docs.length > 0 ? (
              <div className="mt-3 space-y-1.5">
                {docs.map((d) => (
                  <Link
                    key={d.id}
                    href={`/documents/${d.id}`}
                    className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-[12.5px] transition hover:bg-surface-hover"
                  >
                    <span className="truncate">{d.number}</span>
                    <span className="text-muted">{DOC_TYPES[d.kind as keyof typeof DOC_TYPES]}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[11.5px] text-muted">
                Акт для клиента, счёт на оплату и договор-заказ — печать и PDF.
              </p>
            )}
          </Card>

          <Card id="diag" className="scroll-mt-[124px] p-5">
            <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold">
              <Stethoscope className="size-4 text-muted" /> Диагностика ходовой
            </h2>
            <p className="text-[11.5px] leading-relaxed text-muted">
              Мастер отмечает узлы с телефона: норма, внимание, замена. Можно распечатать лист с
              отметками или пустой бланк для ручки.
            </p>
            {diag.checked > 0 || diag.symptoms > 0 ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <Badge tone="blue">
                  отмечено {diag.checked} из {diag.total}
                </Badge>
                {diag.symptoms > 0 ? <Badge tone="slate">признаков: {diag.symptoms}</Badge> : null}
                {diag.attention > 0 ? <Badge tone="amber">внимание: {diag.attention}</Badge> : null}
                {diag.replace > 0 ? <Badge tone="red">замена: {diag.replace}</Badge> : null}
              </div>
            ) : (
              <p className="mt-2 rounded-lg bg-surface-hover px-2.5 py-1.5 text-[11px] text-muted">
                Лист ещё не заполнен
              </p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button asChild size="sm">
                <Link href={`/orders/${order.id}/diagnostics`}>
                  {diag.checked > 0 || diag.symptoms > 0 ? "Открыть лист" : "Заполнить"}
                </Link>
              </Button>
              <Button asChild size="sm" variant="secondary">
                <Link href={`/print/diagnostics/${order.id}?blank=1`} target="_blank">
                  Пустой бланк
                </Link>
              </Button>
            </div>
            {diag.checked > 0 || diag.symptoms > 0 ? (
              <Link
                href={`/print/diagnostics/${order.id}`}
                target="_blank"
                className="mt-2 inline-flex items-center gap-1 text-[11.5px] text-brand hover:underline"
              >
                <Printer className="size-3.5" /> Печать с отметками
              </Link>
            ) : null}
          </Card>

          <Card id="master" className="scroll-mt-[124px] p-5">
            <h2 className="text-[15px] font-semibold">Исполнитель</h2>
            <div className="mt-3 flex items-center gap-2.5">
              <Avatar name={order.master_name || "—"} color={order.master_color} size={34} />
              <div>
                <p className="text-[13px] font-medium">{order.master_name || "не назначен"}</p>
                <p className="text-[11.5px] text-muted">
                  {order.status === "closed" ? "Наряд закрыт" : "Работает по наряду"}
                </p>
              </div>
            </div>
            <dl className="mt-4 space-y-2 text-[12.5px]">
              <div className="flex justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-muted"><CalendarClock className="size-3.5" />Создан</dt>
                <dd>{fmtDate(order.created_at)} {fmtTime(order.created_at)}</dd>
              </div>
              {order.started_at ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Начат</dt>
                  <dd>{fmtDate(order.started_at)}</dd>
                </div>
              ) : null}
              {order.closed_at ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Закрыт</dt>
                  <dd>{fmtDate(order.closed_at)}</dd>
                </div>
              ) : null}
              {order.mileage ? (
                <div className="flex justify-between gap-2">
                  <dt className="flex items-center gap-1.5 text-muted"><Gauge className="size-3.5" />Пробег</dt>
                  <dd>{order.mileage.toLocaleString("ru-RU")} км</dd>
                </div>
              ) : null}
            </dl>
            {user?.role === "admin" ? (
              <div className="mt-4 flex justify-end">
                <DeleteOrderButton id={order.id} />
              </div>
            ) : null}
          </Card>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
        <Badge tone="slate">Документов: {docs.length}</Badge>
        <Badge tone="slate">Позиций: {order.items_count}</Badge>
        {order.payment ? <Badge tone="green">Способ: {order.payment}</Badge> : null}
        <span>·</span>
        <Link href="/documents" className="hover:text-ink">Все документы</Link>
      </div>
      <span className="sr-only">
        <Button />
      </span>
    </div>
  );
}
