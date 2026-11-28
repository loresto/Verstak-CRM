import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { currentUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { printAgentOnline } from "@/lib/print";
import { readSettings, setSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Локальное время в формате SQLite — по нему считается окно защиты от двойного запуска. */
function now() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

const START_GUARD_MS = 60 * 1000;

/**
 * Запускает печатный агент на этом компьютере.
 * Агент — отдельный процесс: CRM только стартует его, дальше он живёт сам
 * и забирает задания из очереди print_jobs.
 */
export async function POST() {
  const user = await currentUser();
  if (!user) return Response.json({ ok: false, error: "Не авторизован" }, { status: 401 });
  if (user.role !== "admin") {
    return Response.json({ ok: false, error: "Запускать агент может только администратор" }, { status: 403 });
  }

  if (printAgentOnline()) {
    return Response.json({ ok: true, status: "already" });
  }

  const started = readSettings(["print_agent_started"]).print_agent_started;
  const startedAt = started ? new Date(started.replace(" ", "T")).getTime() : 0;
  if (Number.isFinite(startedAt) && Date.now() - startedAt < START_GUARD_MS) {
    return Response.json({ ok: true, status: "starting" });
  }

  const cli = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
  const script = path.join(process.cwd(), "print-agent", "index.ts");
  if (!fs.existsSync(cli) || !fs.existsSync(script)) {
    return Response.json(
      { ok: false, error: "Не найден агент печати. Установите зависимости: npm install" },
      { status: 500 }
    );
  }

  try {
    // Лог агента — рядом с базой: если принтер не отвечает, причина будет видна.
    const logPath = path.join(process.cwd(), "data", "print-agent.log");
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const logFd = fs.openSync(logPath, "a");
    const child = spawn(process.execPath, [cli, script], {
      cwd: process.cwd(),
      detached: true,
      windowsHide: true,
      stdio: ["ignore", logFd, logFd],
    });
    child.unref();

    setSettings({ print_agent_started: now() });
    logAction(user.id, "print_agent.start", "print_job", undefined, { pid: child.pid ?? null });
    return Response.json({ ok: true, status: "started", pid: child.pid ?? null });
  } catch (e) {
    return Response.json(
      { ok: false, error: e instanceof Error ? e.message : "Не удалось запустить агент" },
      { status: 500 }
    );
  }
}
