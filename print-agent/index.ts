/**
 * Печатный агент CRM: забирает задания из очереди print_jobs, собирает PDF
 * и печатает его на принтере этого компьютера (USB или локальный порт).
 *
 * Запуск:            npm run print-agent
 * Проверка без печати: npm run print-agent -- --once --dry-run
 *
 * Принтер берётся из PRINT_PRINTER, настройки print_printer или системного
 * принтера по умолчанию. Повторный запуск безопасен: задание забирает только
 * один агент (атомарный UPDATE).
 */
import fs from "node:fs";
import path from "node:path";
import { getDefaultPrinter, print } from "pdf-to-printer";
import { sqlite } from "../lib/db";
import { readSettings, setSettings } from "../lib/settings";
import { renderPdf, type DocKind, type DocPayload } from "../lib/pdf";

type Job = {
  id: number;
  document_id: number;
  status: string;
  attempts: number;
  /** Принтер, выбранный при постановке задания; пусто — общий из настроек. */
  printer: string | null;
};

type Doc = {
  id: number;
  kind: string;
  number: string;
  payload: string;
  created_at: string;
};

const ONCE = process.argv.includes("--once");
const DRY = process.argv.includes("--dry-run");
const POLL_MS = Math.max(1000, Number(process.env.PRINT_POLL_MS) || 2500);

// Локальное время — как в SQLite CRM; toISOString дал бы UTC и статус «агент offline».
const now = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function claimJob(): Job | null {
  const job = sqlite
    .prepare(
      "SELECT id, document_id, status, attempts, printer FROM print_jobs WHERE status='pending' ORDER BY id LIMIT 1"
    )
    .get() as Job | undefined;
  if (!job) return null;
  const res = sqlite
    .prepare(
      "UPDATE print_jobs SET status='printing', started_at=?, attempts=attempts+1 WHERE id=? AND status='pending'"
    )
    .run(now(), job.id);
  return res.changes ? job : null;
}

function finishJob(
  id: number,
  status: "printed" | "failed" | "pending",
  printer: string | null,
  error: string | null
) {
  sqlite
    .prepare("UPDATE print_jobs SET status=?, printer=?, error=?, finished_at=? WHERE id=?")
    .run(status, printer, error, status === "pending" ? null : now(), id);
}

function configuredPrinter() {
  return (process.env.PRINT_PRINTER || readSettings(["print_printer"]).print_printer || "").trim();
}

async function processJob(job: Job) {
  const doc = sqlite
    .prepare("SELECT id, kind, number, payload, created_at FROM documents WHERE id = ?")
    .get(job.document_id) as Doc | undefined;
  if (!doc) {
    finishJob(job.id, "failed", null, "Документ удалён");
    return;
  }

  const payload = JSON.parse(doc.payload) as DocPayload;
  const pdf = await renderPdf(doc.kind as DocKind, doc.number, payload, doc.created_at);

  const dir = path.join(process.cwd(), "data", "print-spool");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${doc.number.replace(/[^\p{L}\p{N}._-]+/gu, "_")}-${job.id}.pdf`);
  fs.writeFileSync(file, pdf);

  const printer =
    (job.printer || "").trim() ||
    configuredPrinter() ||
    (await getDefaultPrinter().catch(() => null))?.name ||
    "";

  if (DRY) {
    console.log(
      `[dry-run] ${doc.number} → ${printer || "принтер не найден"} (${file}, ${pdf.length} байт)`
    );
    // Проверка не должна «съедать» задание — возвращаем его в очередь.
    finishJob(job.id, "pending", printer || null, null);
    return;
  }

  if (!printer) throw new Error("Не найден принтер. Подключите его или задайте PRINT_PRINTER.");
  await print(file, { printer });
  finishJob(job.id, "printed", printer, null);
  console.log(`Напечатано: ${doc.number} → ${printer}`);
}

async function tick(lastBeat: { at: number }) {
  // Отметка «агент жив» — по ней CRM показывает, что печать на компьютере доступна.
  if (Date.now() - lastBeat.at > 30_000) {
    setSettings({ print_agent_seen: now() });
    lastBeat.at = Date.now();
  }

  const job = claimJob();
  if (!job) return;
  try {
    await processJob(job);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    finishJob(job.id, "failed", null, message.slice(0, 500));
    console.error(`Задание #${job.id}: ${message}`);
  }
}

async function main() {
  // Задание, зависшее в «печатается» после падения агента, возвращаем в очередь.
  sqlite
    .prepare(
      "UPDATE print_jobs SET status='pending', started_at=NULL WHERE status='printing' AND (started_at IS NULL OR started_at < datetime('now','localtime','-10 minutes'))"
    )
    .run();
  const printer = configuredPrinter() || (await getDefaultPrinter().catch(() => null))?.name || "";
  console.log("Печатный агент CRM запущен");
  console.log(`Принтер: ${printer || "не найден — подключите принтер или задайте PRINT_PRINTER"}`);
  if (DRY) console.log("Режим проверки: на принтер не отправляем");
  console.log("Ожидаю задания… (Ctrl+C для остановки)");

  const lastBeat = { at: 0 };
  do {
    try {
      await tick(lastBeat);
    } catch (e) {
      console.error("Ошибка агента:", e instanceof Error ? e.message : e);
    }
    if (ONCE) break;
    await sleep(POLL_MS);
  } while (true);

  sqlite.close();
}

process.on("SIGINT", () => {
  console.log("\nОстановка печатного агента…");
  setTimeout(() => process.exit(0), 200);
});

main().catch((e) => {
  console.error("Печатный агент упал:", e);
  process.exit(1);
});
