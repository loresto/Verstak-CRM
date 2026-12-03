import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, ClipboardList } from "lucide-react";
import { sqlite } from "@/lib/db";
import { DocumentView } from "@/components/documents/document-view";
import { PrintButton } from "@/components/documents/print-button";
import { PrintToPcButton } from "@/components/documents/print-to-pc";
import { RetryPrintButton } from "@/components/documents/retry-print";
import { lastPrintJob, printAgentOnline, printJobLabel } from "@/lib/print";
import { Button } from "@/components/ui/button";
import { DOC_TYPES } from "@/lib/constants";
import { fmtDate } from "@/lib/date";
import type { DocPayload } from "@/lib/pdf";

export const dynamic = "force-dynamic";

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = sqlite
    .prepare("SELECT * FROM documents WHERE id = ?")
    .get(Number(id)) as
    | { id: number; kind: string; number: string; total: number; payload: string; created_at: string; order_id: number | null }
    | undefined;
  if (!doc) notFound();
  const agentOnline = printAgentOnline();
  const lastJob = lastPrintJob(doc.id);

  let payload: DocPayload;
  try {
    payload = JSON.parse(doc.payload) as DocPayload;
  } catch {
    notFound();
  }

  return (
    <div>
      <div className="no-print">
        <Link
          href="/documents"
          className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" /> Все документы
        </Link>

        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[12px] font-medium text-brand">
              {DOC_TYPES[doc.kind as keyof typeof DOC_TYPES] ?? "Документ"}
            </p>
            <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.03em]">{doc.number}</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {doc.order_id ? (
              <Button asChild variant="ghost" size="sm">
                <Link href={`/orders/${doc.order_id}`}>
                  <ClipboardList className="size-4" /> К наряду
                </Link>
              </Button>
            ) : null}
            {/* На телефоне печатаем только через компьютер: одна главная кнопка «Печать». */}
            <PrintButton documentId={doc.id} className="hidden sm:inline-flex" />
            <PrintToPcButton documentId={doc.id} online={agentOnline} variant="default" />
            {lastJob?.status === "failed" ? <RetryPrintButton jobId={lastJob.id} /> : null}
            <Button asChild size="sm" variant="secondary">
              <a href={`/api/documents/${doc.id}/pdf`}>
                <Download className="size-4" /> Скачать PDF
              </a>
            </Button>
          </div>
        </div>

        <p className="mb-3 text-[11.5px] text-muted">
          {agentOnline
            ? "Печать на компьютере: агент на связи, документ напечатается на принтере сервиса."
            : "Печать на компьютере: агент не запущен — задания будут ждать, пока его не включат."}
          {lastJob ? ` Последнее задание — ${printJobLabel(lastJob)}.` : ""}
        </p>
        <p className="mb-3 text-[11.5px] text-muted">
          Документ от {fmtDate(doc.created_at)} — снимок наряда на этот момент. Правки наряда его не
          меняют.
        </p>
      </div>

      <DocumentView kind={doc.kind} number={doc.number} createdAt={doc.created_at} payload={payload} />
    </div>
  );
}
