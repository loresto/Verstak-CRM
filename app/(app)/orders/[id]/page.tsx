import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  Car,
  ShieldCheck,
  User,
  Wrench,
  CalendarClock,
  Gauge,
  FileText,
  Printer,
  Stethoscope,
  ClipboardList,
  Wallet,
} from "lucide-react";
import { getOrder, historyWorks, listClientOptions, listMasters, listParts, listServices } from "@/lib/queries";
import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import { DOC_TYPES, QUALITY_ITEMS } from "@/lib/constants";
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
import { StageNav, type StageItem } from "@/components/orders/stage-nav";
import { StageFooter } from "@/components/orders/stage-footer";
import { IntakeSteps, type IntakeStep } from "@/components/orders/intake-steps";

export const dynamic = "force-dynamic";

/** Строка сводки на этапе закрытия: что готово, что мешает. */
type ReadyRow = { key: string; label: string; value: string; ok: boolean; stage: string };

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ stage?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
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
  const isAdmin = user?.role === "admin";

  // Готовность считается по данным наряда: что уже закрыто, что осталось.
  const itemsDone = order.items.filter((i) => i.done).length;
  const itemsTotal = order.items.length;
  const itemsPending = order.items.filter((i) => i.approval === "pending").length;
  const qualityComplete = checklist.length >= QUALITY_ITEMS.length;
  const acceptanceItems = acceptance?.items || {};
  const acceptanceDone = Boolean(acceptance?.at || Object.values(acceptanceItems).some(Boolean));

  // Внутренние шаги приёмки: чек-лист → повреждения → фото → дефектовка → диагностика.
  const intakeSteps: IntakeStep[] = [
    {
      key: "acceptance",
      label: "Чек-лист",
      href: "acceptance",
      hint: acceptance?.at ? "принято" : `${Object.values(acceptanceItems).filter(Boolean).length} из 6`,
      done: Boolean(acceptance?.at),
    },
    {
      key: "damage",
      label: "Повреждения",
      href: "damage",
      hint: damages.length ? `отмечено ${damages.length}` : acceptanceItems.damage ? "зафиксированы" : "на схеме",
      done: damages.length > 0 || Boolean(acceptanceItems.damage),
    },
    {
      key: "photos",
      label: "Фото «до»",
      href: "photos",
      hint: photos.length ? `снимков: ${photos.length}` : "снимите машину",
      done: photos.some((p) => p.kind === "before"),
    },
    {
      key: "defect",
      label: "Дефектовка",
      href: "defect",
      hint: itemsTotal
        ? `${order.items.filter((i) => i.approval !== "pending").length} из ${itemsTotal}`
        : "нет позиций",
      done: itemsTotal > 0 && order.items.every((i) => i.approval !== "pending"),
    },
    {
      key: "diag",
      label: "Диагностика",
      href: "diag",
      hint:
        diag.checked > 0 || diag.symptoms > 0
          ? `узлов: ${diag.checked}${diag.attention + diag.replace > 0 ? `, требуют внимания: ${diag.attention + diag.replace}` : ""}`
          : "лист не заполнен",
      done: diag.checked > 0 || diag.symptoms > 0,
    },
  ];
  const intakeDone = intakeSteps.filter((s) => s.done).length;

  // Этапы наряда. У мастера их меньше: оплату, документы и закрытие ведёт приёмщик.
  const stages: StageItem[] = [
    {
      key: "acceptance",
      label: "Приёмка",
      hint: `заполнено ${intakeDone} из ${intakeSteps.length}`,
      done: Boolean(acceptance?.at),
    },
    {
      key: "approval",
      label: "Согласование",
      hint: itemsTotal === 0 ? "нет позиций" : itemsPending ? `без решения: ${itemsPending}` : "все решены",
      done: itemsTotal > 0 && itemsPending === 0,
    },
    {
      key: "works",
      label: "Работы",
      hint: itemsTotal ? `${itemsDone} из ${itemsTotal}` : "нет позиций",
      done: itemsTotal > 0 && itemsDone === itemsTotal,
    },
    {
      key: "quality",
      label: "Контроль",
      hint: `${checklist.length} из ${QUALITY_ITEMS.length}`,
      done: qualityComplete,
    },
    ...(isAdmin
      ? ([
          {
            key: "payment",
            label: "Оплата",
            hint: due > 0 ? `долг ${money(due)}` : "оплачено",
            done: due <= 0,
          },
          {
            key: "close",
            label: "Закрытие",
            hint: order.status === "closed" ? "наряд закрыт" : "акт и печать",
            done: order.status === "closed",
          },
        ] as StageItem[])
      : []),
  ];
  const allowed = stages.map((s) => s.key);
  const active =
    sp.stage && allowed.includes(sp.stage)
      ? sp.stage
      : (stages.find((s) => !s.done)?.key ?? stages[stages.length - 1].key);
  const index = Math.max(0, stages.findIndex((s) => s.key === active));
  const nextStage = stages[index + 1];

  // Сводка готовности на этапе закрытия.
  const readyRows: ReadyRow[] = [
    {
      key: "acceptance",
      label: "Приёмка",
      value: `заполнено ${intakeDone} из ${intakeSteps.length}`,
      ok: Boolean(acceptance?.at),
      stage: "acceptance",
    },
    {
      key: "approval",
      label: "Решения по позициям",
      value: itemsPending ? `без решения: ${itemsPending}` : "все решены",
      ok: itemsTotal > 0 && itemsPending === 0,
      stage: "approval",
    },
    {
      key: "works",
      label: "Выполнение работ",
      value: `${itemsDone} из ${itemsTotal}`,
      ok: itemsTotal > 0 && itemsDone === itemsTotal,
      stage: "works",
    },
    {
      key: "quality",
      label: "Контроль качества",
      value: `${checklist.length} из ${QUALITY_ITEMS.length} — без него наряд не закрыть`,
      ok: qualityComplete,
      stage: "quality",
    },
    ...(isAdmin
      ? [
          {
            key: "payment",
            label: "Оплата",
            value: due > 0 ? `долг ${money(due)}` : "оплачено полностью",
            ok: due <= 0,
            stage: "payment",
          },
        ]
      : []),
  ];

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
        subtitle={`${order.client_name || "клиент не указан"} · ${order.plate || "без номера"} · ${fmtDateTime(order.created_at)}`}
      >
        <OrderStatusBadge status={order.status} />
      </PageHeader>

      <OrderStatusBar orderId={order.id} status={order.status} />

      <StageNav orderId={order.id} stages={stages} active={active} />

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {active === "acceptance" ? (
            <Card id="acceptance" className="scroll-mt-[124px] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                  <ShieldCheck className="size-4 text-muted" /> Приёмка автомобиля
                </h2>
                <span className="text-[11.5px] text-muted">От сдачи машины клиентом до дефектовки</span>
              </div>

              <div className="p-4">
                <IntakeSteps steps={intakeSteps} />
              </div>

              <div className="border-t border-line p-4">
                <h3 className="mb-3 text-[13px] font-semibold">Чек-лист приёмки</h3>
                <Acceptance orderId={order.id} data={acceptance} damages={damages.length} />
              </div>

              <div id="damage" className="scroll-mt-[124px] border-t border-line p-4">
                <h3 className="mb-3 flex items-center gap-2 text-[13px] font-semibold">
                  <Car className="size-4 text-muted" /> Повреждения на кузове
                </h3>
                <DamageMap orderId={order.id} damages={damages} canEdit={canEditOrder} />
              </div>

              <div id="photos" className="scroll-mt-[124px] border-t border-line p-4">
                <h3 className="mb-3 flex items-center gap-2 text-[13px] font-semibold">
                  <Camera className="size-4 text-muted" /> Фото до и после
                </h3>
                <OrderPhotos
                  orderId={order.id}
                  photos={photos.map<OrderPhoto>((p) => ({ ...p, url: `/api/photos/${p.id}` }))}
                />
              </div>

              <div id="defect" className="scroll-mt-[124px] border-t border-line p-4">
                <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
                  <ClipboardList className="size-4 text-muted" /> Дефектовка
                </h3>
                <p className="text-[12px] leading-relaxed text-muted">
                  Позиции наряда и решение клиента по ним — на этапе «Согласование».
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button asChild size="sm" variant="secondary">
                    <Link href={`/orders/${order.id}?stage=approval`}>Перейти к согласованию</Link>
                  </Button>
                  <span className="text-[11.5px] text-muted">
                    Сейчас: {itemsTotal ? `позиции: ${itemsTotal}, без решения: ${itemsPending}` : "позиций нет"}
                  </span>
                </div>
              </div>

              <div id="diag" className="scroll-mt-[124px] border-t border-line p-4">
                <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
                  <Stethoscope className="size-4 text-muted" /> Диагностика ходовой
                </h3>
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
              </div>
            </Card>
          ) : null}

          {active === "approval" ? (
            <Card id="approval" className="scroll-mt-[124px] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                  <ClipboardList className="size-4 text-muted" /> Доп. работы — решение клиента
                </h2>
                <span className="text-[11.5px] text-muted">
                  {itemsTotal === 0 ? "позиций нет" : itemsPending ? `без решения: ${itemsPending}` : "все позиции решены"}
                </span>
              </div>
              <div className="p-4">
                <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
                  Отметьте по каждой позиции, что клиент согласовал. Эти отметки идут в дефектную
                  ведомость клиенту. Повторное нажатие снимает решение.
                </p>
                <DefectApprovals orderId={order.id} items={order.items} />
                <div className="mt-3">
                  <SendApprovalButton orderId={order.id} />
                </div>
              </div>
            </Card>
          ) : null}

          {active === "works" ? (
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
          ) : null}

          {active === "quality" ? (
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
          ) : null}

          {active === "payment" && isAdmin ? (
            <Card id="payment" className="scroll-mt-[124px] p-5">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <Wallet className="size-4 text-muted" /> Оплата
              </h2>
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
          ) : null}

          {active === "close" && isAdmin ? (
            <Card id="close" className="scroll-mt-[124px] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                  <FileText className="size-4 text-muted" /> Закрытие наряда
                </h2>
                <span className="text-[11.5px] text-muted">
                  {order.status === "closed" ? "Наряд закрыт" : "Проверьте готовность и создайте акт"}
                </span>
              </div>

              <div className="divide-y divide-line">
                {readyRows.map((r) => (
                  <Link
                    key={r.key}
                    href={`/orders/${order.id}?stage=${r.stage}`}
                    className="flex items-center gap-2.5 px-4 py-2.5 transition-colors hover:bg-surface-hover"
                  >
                    <span
                      className={
                        r.ok
                          ? "grid size-5 shrink-0 place-items-center rounded-full bg-success-bright text-white"
                          : "grid size-5 shrink-0 place-items-center rounded-full border border-line text-[10px] text-muted"
                      }
                    >
                      {r.ok ? "✓" : "•"}
                    </span>
                    <span className="min-w-0 flex-1 text-[13px]">{r.label}</span>
                    <span className={`text-[12px] ${r.ok ? "text-muted" : "font-medium text-danger"}`}>
                      {r.value}
                    </span>
                  </Link>
                ))}
              </div>

              <div className="border-t border-line p-4">
                <h3 className="mb-3 text-[13px] font-semibold">Документы</h3>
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
              </div>
            </Card>
          ) : null}
        </div>

        {/* Справочная колонка: контекст и деньги, без дублирования действий этапа. */}
        <div className="space-y-4 lg:sticky lg:top-[124px] lg:self-start">
          <Card id="order" className="scroll-mt-[124px] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold">Клиент и автомобиль</h2>
              <OrderEditDialog order={order} clients={clients} masters={masters} />
            </div>
            <div className="space-y-2.5">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                  <User className="size-3.5" />
                </span>
                <div className="min-w-0">
                  {order.client_id ? (
                    <Link href={`/clients/${order.client_id}`} className="text-[13.5px] font-medium hover:text-brand">
                      {order.client_name || "—"}
                    </Link>
                  ) : (
                    <p className="text-[13.5px] font-medium">—</p>
                  )}
                  <p className="text-[11.5px] text-muted">{fmtPhone(order.client_phone)}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-info-soft text-info">
                  <Car className="size-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="font-mono text-[13px] font-medium">{order.plate || "—"}</p>
                  <p className="text-[11.5px] text-muted">
                    {[order.make, order.model].filter(Boolean).join(" ") || "не указан"}
                    {order.mileage ? ` · ${order.mileage.toLocaleString("ru-RU")} км` : ""}
                  </p>
                </div>
              </div>
            </div>

            {order.complaint ? (
              <div className="mt-3 rounded-lg bg-surface-hover px-2.5 py-2 text-[12px]">
                <span className="text-muted">Жалоба: </span>
                {order.complaint}
              </div>
            ) : null}
            {order.note ? (
              <div className="mt-1.5 rounded-lg bg-warning-soft px-2.5 py-2 text-[12px] text-warning">{order.note}</div>
            ) : null}

            <div className="mt-3 rounded-lg border border-line p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="text-[12px] font-medium">Гарантия</p>
                {order.warranty_of ? <Badge tone="blue">гарантийный случай</Badge> : null}
              </div>
              {order.warranty_of ? (
                <div className="mt-1.5 space-y-1">
                  <p className="text-[11px] text-muted">Клиент вернулся с той же неисправностью.</p>
                  {order.warranty_number ? (
                    <Link
                      href={`/orders/${order.warranty_of}`}
                      className="text-[11.5px] font-medium text-brand hover:underline"
                    >
                      Исходный наряд № {order.warranty_number}
                    </Link>
                  ) : null}
                </div>
              ) : canManage ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <WarrantyButton orderId={order.id} />
                  <span className="text-[10.5px] text-muted">Повторный наряд: те же работы, 0 ₽.</span>
                </div>
              ) : (
                <p className="mt-1 text-[11px] text-muted">Наряд без гарантийных работ.</p>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold">Деньги</h2>
              <span className="text-[11px] text-muted">Наряд {order.number}</span>
            </div>
            <dl className="mt-2.5 space-y-1.5 text-[12.5px]">
              <div className="flex justify-between">
                <dt className="text-muted">Итого</dt>
                <dd className="tabular-nums">{money(order.total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Оплачено</dt>
                <dd className="tabular-nums">{money(order.paid)}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-1.5">
                <dt className="text-muted">Осталось</dt>
                <dd className={due > 0 ? "font-semibold text-danger" : "font-semibold text-success"}>
                  {due > 0 ? money(due) : "оплачено"}
                </dd>
              </div>
            </dl>
            {due > 0 && isAdmin ? (
              <Link
                href={`/orders/${order.id}?stage=payment`}
                className="mt-2.5 inline-flex items-center gap-1 text-[11.5px] text-brand hover:underline"
              >
                <Wallet className="size-3.5" /> Принять оплату
              </Link>
            ) : null}
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold">Документы</h2>
              <span className="text-[11px] text-muted">{docs.length}</span>
            </div>
            {docs.length > 0 ? (
              <div className="mt-2 space-y-1">
                {docs.map((d) => (
                  <Link
                    key={d.id}
                    href={`/documents/${d.id}`}
                    className="flex items-center justify-between rounded-lg border border-line px-2.5 py-1.5 text-[12px] transition hover:bg-surface-hover"
                  >
                    <span className="truncate">{d.number}</span>
                    <span className="ml-2 shrink-0 text-[11px] text-muted">
                      {DOC_TYPES[d.kind as keyof typeof DOC_TYPES]}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-[11px] text-muted">Пока нет. Создать акт и счёт — на этапе «Закрытие».</p>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="text-[14px] font-semibold">Исполнитель</h2>
            <div className="mt-2.5 flex items-center gap-2.5">
              <Avatar name={order.master_name || "—"} color={order.master_color} size={32} />
              <div>
                <p className="text-[12.5px] font-medium">{order.master_name || "не назначен"}</p>
                <p className="text-[11px] text-muted">
                  {order.status === "closed" ? "Наряд закрыт" : "Работает по наряду"}
                </p>
              </div>
            </div>
            <dl className="mt-3 space-y-1.5 text-[12px]">
              <div className="flex justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-muted">
                  <CalendarClock className="size-3.5" />
                  Создан
                </dt>
                <dd>
                  {fmtDate(order.created_at)} {fmtTime(order.created_at)}
                </dd>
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
                  <dt className="flex items-center gap-1.5 text-muted">
                    <Gauge className="size-3.5" />
                    Пробег
                  </dt>
                  <dd>{order.mileage.toLocaleString("ru-RU")} км</dd>
                </div>
              ) : null}
            </dl>
            <div className="mt-3">
              <PartsEta orderId={order.id} value={order.parts_eta} />
            </div>
            {isAdmin ? (
              <div className="mt-3 flex justify-end">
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
        <Link href="/documents" className="hover:text-ink">
          Все документы
        </Link>
      </div>
      <StageFooter
        orderId={order.id}
        index={index}
        total={stages.length}
        label={stages[index].label}
        prev={index > 0 ? stages[index - 1].key : undefined}
        next={nextStage ? { key: nextStage.key, label: `К этапу «${nextStage.label}»` } : undefined}
        hint={
          active === "payment" && due > 0
            ? `Осталось принять ${money(due)}. Наряд можно закрыть и с долгом.`
            : active === "acceptance"
              ? "Приёмку можно дозаполнить позже — этап не блокирует работы."
              : undefined
        }
        closing={
          active === "close"
            ? {
                closed: order.status === "closed",
                canClose: qualityComplete,
                hint:
                  order.status === "closed"
                    ? "Наряд закрыт. Кнопка отправит акт на печать ещё раз."
                    : qualityComplete
                      ? "Акт создастся и уйдёт в очередь печати на компьютере."
                      : `Сначала отметьте контроль качества — ${checklist.length} из ${QUALITY_ITEMS.length}.`,
              }
            : undefined
        }
      />
    </div>
  );
}
