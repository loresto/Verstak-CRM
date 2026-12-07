import "server-only";
import { sqlite } from "@/lib/db";
import { readSettings, setSettings } from "@/lib/settings";
import { botWorkerOnline } from "@/lib/bot/status";
import { printAgentOnline } from "@/lib/print";
import { notifyAdminMax } from "@/lib/notify";

export type HealthIssue = {
  key: "bot" | "print" | "notify";
  text: string;
  level: "warn" | "error";
};

export type Health = {
  botConfigured: boolean;
  botOnline: boolean;
  botLastPoll: string;
  printOnline: boolean;
  printPending: number;
  printFailed: number;
  notifyPending: number;
  issues: HealthIssue[];
};

const count = (sql: string) => (sqlite.prepare(sql).get() as { n: number }).n;

/** Состояние фоновых процессов: бот MAX, печатный агент, очередь уведомлений. */
export function systemHealth(): Health {
  const s = readSettings(["bot_token", "bot_last_poll"]);
  const botConfigured = Boolean(s.bot_token || process.env.MAX_BOT_TOKEN);
  const botOnline = botConfigured && botWorkerOnline(s.bot_last_poll);
  const printOnline = printAgentOnline();
  const printPending = count("SELECT COUNT(*) n FROM print_jobs WHERE status IN ('pending','printing')");
  const printFailed = count("SELECT COUNT(*) n FROM print_jobs WHERE status = 'failed'");
  const notifyPending = count("SELECT COUNT(*) n FROM notify_outbox WHERE status IN ('pending','sending')");

  const issues: HealthIssue[] = [];
  if (botConfigured && !botOnline) {
    issues.push({
      key: "bot",
      level: "error",
      text: s.bot_last_poll
        ? `Бот MAX не отвечает с ${s.bot_last_poll.slice(11, 16)}`
        : "Бот MAX не запускался",
    });
  }
  if (printPending > 0 && !printOnline) {
    issues.push({
      key: "print",
      level: "error",
      text: `Печать стоит: агент offline, в очереди ${printPending}`,
    });
  } else if (printPending > 0) {
    issues.push({ key: "print", level: "warn", text: `Очередь печати: ${printPending}` });
  }
  if (printFailed > 0) {
    issues.push({ key: "print", level: "warn", text: `Ошибок печати: ${printFailed}` });
  }
  if (notifyPending > 20) {
    issues.push({ key: "notify", level: "warn", text: `Очередь уведомлений: ${notifyPending}` });
  }

  return {
    botConfigured,
    botOnline,
    botLastPoll: s.bot_last_poll,
    printOnline,
    printPending,
    printFailed,
    notifyPending,
    issues,
  };
}

/**
 * Один алерт администратору в MAX, если что-то отвалилось. Не чаще раза в 6 часов,
 * чтобы падение бота не превратилось в поток сообщений.
 */
export async function maybeAlertHealth(): Promise<void> {
  const health = systemHealth();
  if (!health.issues.length) return;
  if (!health.botConfigured) return;

  const last = readSettings(["health_alert_at"]).health_alert_at;
  if (last) {
    const t = new Date(last.replace(" ", "T")).getTime();
    if (Number.isFinite(t) && Date.now() - t < 6 * 3600 * 1000) return;
  }
  setSettings({ health_alert_at: new Date().toISOString().slice(0, 19).replace("T", " ") });

  const lines = health.issues.map((i) => `• ${i.text}`).join("\n");
  await notifyAdminMax(`⚠ Верстак: внимание к фоновым процессам\n${lines}`, `health:${new Date().toISOString().slice(0, 13)}`);
}
