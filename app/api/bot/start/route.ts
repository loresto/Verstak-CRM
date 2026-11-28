import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { currentUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { botWorkerOnline } from "@/lib/bot/status";
import { readSettings, setSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

function now() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

const START_GUARD_MS = 60 * 1000;

/**
 * Запускает процесс MAX-бота на этом компьютере.
 * Бот — отдельный процесс: он читает события из релея и отвечает клиентам,
 * CRM только стартует его и показывает состояние.
 */
export async function POST() {
  const user = await currentUser();
  if (!user) return Response.json({ ok: false, error: "Не авторизован" }, { status: 401 });
  if (user.role !== "admin") {
    return Response.json({ ok: false, error: "Запускать бота может только администратор" }, { status: 403 });
  }

  const settings = readSettings(["bot_started", "bot_token", "max_relay_token"]);
  if (!settings.bot_token || !settings.max_relay_token) {
    return Response.json(
      { ok: false, error: "Не задан токен бота или токен релея — заполните их в настройках выше" },
      { status: 400 }
    );
  }

  if (botWorkerOnline()) {
    return Response.json({ ok: true, status: "already" });
  }

  const startedAt = settings.bot_started ? new Date(settings.bot_started.replace(" ", "T")).getTime() : 0;
  if (Number.isFinite(startedAt) && Date.now() - startedAt < START_GUARD_MS) {
    return Response.json({ ok: true, status: "starting" });
  }

  const cli = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
  const script = path.join(process.cwd(), "bot", "index.ts");
  if (!fs.existsSync(cli) || !fs.existsSync(script)) {
    return Response.json(
      { ok: false, error: "Не найден воркер бота. Установите зависимости: npm install" },
      { status: 500 }
    );
  }

  try {
    // Лог бота — рядом с базой: по нему видно, подключился ли он к релею.
    const logPath = path.join(process.cwd(), "data", "bot.log");
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const logFd = fs.openSync(logPath, "a");
    const child = spawn(process.execPath, [cli, script], {
      cwd: process.cwd(),
      detached: true,
      windowsHide: true,
      stdio: ["ignore", logFd, logFd],
    });
    child.unref();

    setSettings({ bot_started: now() });
    logAction(user.id, "bot.start", "bot", undefined, { pid: child.pid ?? null });
    return Response.json({ ok: true, status: "started", pid: child.pid ?? null });
  } catch (e) {
    return Response.json(
      { ok: false, error: e instanceof Error ? e.message : "Не удалось запустить бота" },
      { status: 500 }
    );
  }
}
