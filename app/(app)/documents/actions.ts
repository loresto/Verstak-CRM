"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, documents, printJobs, sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { readSettings } from "@/lib/settings";
import { notifyClient } from "@/lib/notify";
import { ensureClientToken } from "@/lib/cabinet";

/**
 * Отправить документ клиенту в MAX: ссылка на его кабинет, где лежат PDF.
 * Сам файл не грузим в мессенджер — клиент открывает документы по секретной ссылке.
 */
export async function sendDocumentToMax(documentId: number): Promise<{ ok: boolean; error?: string }> {
  await requireUser();
  const doc = sqlite
    .prepare(
      `SELECT d.id, d.number, d.kind, o.client_id, c.name client
       FROM documents d LEFT JOIN orders o ON o.id = d.order_id LEFT JOIN clients c ON c.id = o.client_id
       WHERE d.id = ?`
    )
    .get(documentId) as { id: number; number: string; kind: string; client_id: number | null; client: string | null } | undefined;
  if (!doc) return { ok: false, error: "Документ не найден" };
  if (!doc.client_id) return { ok: false, error: "У документа нет клиента — отправлять некому" };

  const s = readSettings(["public_url"]);
  const base = (s.public_url || "").trim().replace(/\/+$/, "");
  if (!base) return { ok: false, error: "Не задан публичный адрес в настройках" };

  const token = ensureClientToken(doc.client_id);
  const link = `${base}/my/${token}#documents`;
  const ok = await notifyClient(
    doc.client_id,
    `Документ по вашему обслуживанию: № ${doc.number}.\nОткрыть можно в личном кабинете — там же все акты и гарантии.`,
    { buttons: [[{ type: "link", text: "📄 Открыть документы", url: link }]], dedupeKey: `doc:${doc.id}` }
  );
  logAction(null, "document.send_max", "document", doc.id, { ok });
  return ok ? { ok: true } : { ok: false, error: "Клиент не привязан к MAX — попросите его написать боту" };
}

export type PrintQueueResult = {
  ok: boolean;
  error?: string;
  jobId?: number;
  already?: boolean;
};

/**
 * Поставить документ в очередь печати. Печатает не сервер, а агент на компьютере,
 * к которому подключён принтер (USB/локальный порт).
 */
export async function queueDocumentPrint(documentId: number): Promise<PrintQueueResult> {
  const user = await requireUser();
  const doc = db
    .select({ id: documents.id })
    .from(documents)
    .where(eq(documents.id, documentId))
    .get();
  if (!doc) return { ok: false, error: "Документ не найден" };

  const active = db
    .select({ id: printJobs.id })
    .from(printJobs)
    .where(
      and(eq(printJobs.documentId, documentId), inArray(printJobs.status, ["pending", "printing"]))
    )
    .orderBy(desc(printJobs.id))
    .get();
  if (active) return { ok: true, jobId: active.id, already: true };

  const job = db
    .insert(printJobs)
    .values({ documentId, createdBy: user.id })
    .returning({ id: printJobs.id })
    .get();

  logAction(user.id, "document.print", "document", documentId, { jobId: job.id });
  revalidatePath(`/documents/${documentId}`);
  revalidatePath("/documents");
  return { ok: true, jobId: job.id };
}
