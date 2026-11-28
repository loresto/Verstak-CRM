import "server-only";
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";

export type PrintJobStatus = "pending" | "printing" | "printed" | "failed";

export type PrintJob = {
  id: number;
  document_id: number;
  status: PrintJobStatus;
  printer: string | null;
  error: string | null;
  attempts: number;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  created_by: number | null;
};

/** Последнее задание печати по документу — чтобы показать статус на экране. */
export function lastPrintJob(documentId: number): PrintJob | null {
  const row = sqlite
    .prepare("SELECT * FROM print_jobs WHERE document_id = ? ORDER BY id DESC LIMIT 1")
    .get(documentId) as PrintJob | undefined;
  return row ?? null;
}

/**
 * Печатный агент пишет отметку времени каждые полминуты. Если её нет дольше
 * двух минут — значит, на компьютере он не запущен и задания будут ждать.
 */
export function printAgentOnline(): boolean {
  const seen = readSettings(["print_agent_seen"]).print_agent_seen;
  if (!seen) return false;
  const t = new Date(seen.replace(" ", "T")).getTime();
  return Number.isFinite(t) && Date.now() - t < 2 * 60 * 1000;
}

export function printJobLabel(job: PrintJob | null): string {
  if (!job) return "";
  if (job.status === "pending") return "в очереди";
  if (job.status === "printing") return "печатается";
  if (job.status === "printed") return `напечатано${job.finished_at ? ` в ${job.finished_at.slice(11, 16)}` : ""}`;
  return job.error ? `ошибка: ${job.error}` : "ошибка печати";
}
