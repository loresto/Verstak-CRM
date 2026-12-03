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
  const me = await requireUser();
  if (me.role === "master") return { ok: false, error: "Отправляет администратор" };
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
/** Повторить неудачное задание печати: снова ставим его в очередь. */
export async function retryPrintJob(jobId: number): Promise<PrintQueueResult> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Печать доступна администратору" };
  const job = db
    .select({ id: printJobs.id, documentId: printJobs.documentId, status: printJobs.status })
    .from(printJobs)
    .where(eq(printJobs.id, jobId))
    .get();
  if (!job) return { ok: false, error: "Задание не найдено" };
  if (job.status !== "failed") return { ok: false, error: "Повторить можно только задание с ошибкой" };
  db.update(printJobs)
    .set({ status: "pending", error: null, startedAt: null, finishedAt: null })
    .where(eq(printJobs.id, jobId))
    .run();
  logAction(user.id, "document.print_retry", "document", job.documentId, { jobId });
  revalidatePath(`/documents/${job.documentId}`);
  return { ok: true, jobId };
}

export async function queueDocumentPrint(documentId: number): Promise<PrintQueueResult> {
  const user = await requireUser();
  if (user.role === "master") return { ok: false, error: "Печать доступна администратору" };
  const doc = db
    .select({ id: documents.id, kind: documents.kind })
    .from(documents)
    .where(eq(documents.id, documentId))
    .get();
  if (!doc) return { ok: false, error: "Документ не найден" };

  // Чек и А4 могут печататься на разных принтерах: вид документа решает, какой брать.
  const s = readSettings(["print_printer", "print_printer_a4"]);
  const printer =
    doc.kind === "receipt"
      ? s.print_printer
      : s.print_printer_a4 || s.print_printer;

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
    .values({ documentId, createdBy: user.id, printer: printer || null })
    .returning({ id: printJobs.id })
    .get();

  logAction(user.id, "document.print", "document", documentId, { jobId: job.id });
  revalidatePath(`/documents/${documentId}`);
  revalidatePath("/documents");
  return { ok: true, jobId: job.id };
}
