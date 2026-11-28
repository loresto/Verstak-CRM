import Link from "next/link";
import { Download, FileText } from "lucide-react";
import { listDocuments } from "@/lib/queries";
import { DOC_TYPES } from "@/lib/constants";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Empty } from "@/components/empty";
import { Button } from "@/components/ui/button";
import { fmtDate } from "@/lib/date";
import { printAgentOnline } from "@/lib/print";
import { PrintAgentButton } from "@/components/documents/print-agent-button";
import { SendDocumentToMax } from "@/components/documents/send-to-max";
import { money } from "@/lib/utils";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const DOC_KINDS = {
  service: "Работа",
  part: "Запчасть",
};

/** Короткие подписи — длинные названия не влезают в бейдж на телефоне. */
const DOC_SHORT: Record<string, string> = {
  act: "Акт",
  invoice: "Счёт",
  contract: "Договор",
  upd: "УПД",
  warranty: "Талон",
  defect: "Ведомость",
  receipt: "Товарный чек",
};

const TABS = [
  { value: "all", label: "Все" },
  ...Object.entries(DOC_TYPES).map(([value, label]) => ({ value, label })),
];

const KIND_TABS = [
  { value: "all", label: "Все" },
  ...Object.entries(DOC_KINDS).map(([value, label]) => ({ value, label })),
];

const badgeTone = (kind: string) =>
  kind === "act" ? "green" : kind === "invoice" ? "blue" : "violet";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; q?: string; itemKind?: string }>;
}) {
  const sp = await searchParams;
  const kind = sp.kind || "all";
  const q = sp.q || "";
  const itemKind = sp.itemKind === "service" || sp.itemKind === "part" ? sp.itemKind : undefined;
  const rows = listDocuments(q, itemKind).filter((d) => kind === "all" || d.kind === kind);
  const total = rows.reduce((s, d) => s + d.total, 0);

  return (
    <div>
      <PageHeader
        title="Документы"
        subtitle={`${rows.length} документов · ${money(total)} · акты, счета и договоры из нарядов`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <PrintAgentButton online={printAgentOnline()} />
          <Button asChild size="sm" variant="secondary">
            <Link href="/orders">Создать из наряда</Link>
          </Button>
        </div>
      </PageHeader>

      {/* Одна прокручиваемая строка вместо трёх рядов чипов на телефоне. */}
      <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={`/documents?kind=${t.value}${itemKind ? `&itemKind=${itemKind}` : ""}`}
            className={cn(
              "inline-flex h-8 shrink-0 items-center rounded-lg px-3 text-[12.5px] transition-colors",
              kind === t.value
                ? "bg-brand text-white shadow-sm"
                : "border border-line bg-surface text-muted hover:text-ink"
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>
      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
        {KIND_TABS.map((t) => (
          <Link
            key={t.value}
            href={`/documents?kind=${kind}${t.value === "all" ? "" : `&itemKind=${t.value}`}`}
            className={cn(
              "inline-flex h-8 shrink-0 items-center rounded-lg px-3 text-[12.5px] transition-colors",
              (itemKind ?? "all") === t.value
                ? "bg-brand-soft font-medium text-brand"
                : "border border-line bg-surface text-muted hover:text-ink"
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <Card>
        {rows.length === 0 ? (
          <Empty
            title="Документов пока нет"
            hint="Откройте заказ-наряд и создайте акт, счёт или договор — документ появится здесь."
          />
        ) : (
          <>
            {/* Телефон: карточки, иначе таблица из семи колонок не помещается. */}
            <div className="divide-y divide-line sm:hidden">
              {rows.map((d) => (
                <div key={d.id} className="flex items-start gap-3 px-4 py-3">
                  <Link href={`/documents/${d.id}`} className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="size-3.5 shrink-0 text-muted" />
                      <span className="truncate text-[13.5px] font-medium">{d.number}</span>
                      <Badge tone={badgeTone(d.kind)}>{DOC_SHORT[d.kind] ?? d.kind}</Badge>
                    </div>
                    <p className="mt-1 truncate text-[12px] text-muted">
                      {d.client_name || "—"}
                      {d.order_number ? ` · ${d.order_number}` : ""}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">{fmtDate(d.created_at)}</p>
                  </Link>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[13px] font-semibold tabular-nums">{money(d.total)}</span>
                    <a
                      href={`/api/documents/${d.id}/pdf`}
                      className="inline-grid size-8 place-items-center rounded-md text-muted transition hover:bg-surface-muted hover:text-ink"
                      title="Скачать PDF"
                    >
                      <Download className="size-4" />
                    </a>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden sm:block">
              <Table>
                <THead>
                  <tr>
                    <th>Документ</th>
                    <th>Тип</th>
                    <th>Клиент</th>
                    <th>Наряд</th>
                    <th>Дата</th>
                    <th className="text-right">Сумма</th>
                    <th />
                  </tr>
                </THead>
                <TBody>
                  {rows.map((d) => (
                    <Row key={d.id}>
                      <td>
                        <Link href={`/documents/${d.id}`} className="inline-flex items-center gap-1.5 font-medium hover:text-brand">
                          <FileText className="size-3.5 text-muted" />
                          {d.number}
                        </Link>
                      </td>
                      <td>
                        <Badge tone={badgeTone(d.kind)}>
                          {DOC_TYPES[d.kind as keyof typeof DOC_TYPES]}
                        </Badge>
                      </td>
                      <td className="text-[12.5px]">{d.client_name || "—"}</td>
                      <td>
                        {d.order_id ? (
                          <Link href={`/orders/${d.order_id}`} className="font-mono text-[11.5px] text-muted hover:text-brand">
                            {d.order_number}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="whitespace-nowrap text-[12px] text-muted">{fmtDate(d.created_at)}</td>
                      <td className="text-right font-medium tabular-nums">{money(d.total)}</td>
                      <td className="text-right">
                        <div className="flex items-center justify-end">
                          <SendDocumentToMax documentId={d.id} />
                          <a
                            href={`/api/documents/${d.id}/pdf`}
                            className="inline-grid size-7 place-items-center rounded-md text-muted transition hover:bg-surface-muted hover:text-ink"
                            title="Скачать PDF"
                          >
                            <Download className="size-3.5" />
                          </a>
                        </div>
                      </td>
                    </Row>
                  ))}
                </TBody>
              </Table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
