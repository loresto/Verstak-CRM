import { notFound, redirect } from "next/navigation";
import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { DocumentView } from "@/components/documents/document-view";
import { PrintNowButton } from "@/components/documents/print-button";
import { PrintToPcButton } from "@/components/documents/print-to-pc";
import { printAgentOnline } from "@/lib/print";
import type { DocPayload } from "@/lib/pdf";

export const dynamic = "force-dynamic";

export default async function DocumentPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const doc = sqlite
    .prepare("SELECT id, kind, number, payload, created_at FROM documents WHERE id = ?")
    .get(Number(id)) as
    | { id: number; kind: string; number: string; payload: string; created_at: string }
    | undefined;
  if (!doc) notFound();

  let payload: DocPayload;
  try {
    payload = JSON.parse(doc.payload) as DocPayload;
  } catch {
    notFound();
  }

  // УПД печатаем в альбомной ориентации — как бланк ТОРГ-12.
  const landscape = doc.kind === "upd";

  return (
    <div className="min-h-screen bg-surface-sunken py-6 print:bg-surface print:py-0">
      {landscape ? (
        <style>{`@page { size: A4 landscape; margin: 8mm 6mm 8mm 10mm; }`}</style>
      ) : null}
      <div
        className={`no-print mx-auto mb-4 flex w-full flex-wrap items-center justify-between gap-2 px-2 ${
          landscape ? "max-w-[297mm]" : "max-w-[210mm]"
        }`}
      >
        <p className="text-[12px] text-muted">Печать документа {doc.number}</p>
        <div className="flex flex-wrap items-center gap-2">
          <PrintToPcButton documentId={doc.id} online={printAgentOnline()} variant="default" />
          {/* На телефоне браузерная печать бесполезна — остаётся печать через компьютер. */}
          <PrintNowButton className="hidden sm:inline-flex" />
        </div>
      </div>
      <div className="print:block">
        <DocumentView kind={doc.kind} number={doc.number} createdAt={doc.created_at} payload={payload} />
      </div>
    </div>
  );
}
