import { readSettings } from "@/lib/settings";

/** Воркер бота пишет «пульс» раз в 15 секунд; дольше двух минут — считаем, что он не запущен. */
const STALE_MS = 2 * 60 * 1000;

export function botWorkerOnline(lastPoll?: string | null): boolean {
  const seen = lastPoll ?? readSettings(["bot_last_poll"]).bot_last_poll;
  if (!seen) return false;
  const t = new Date(seen.replace(" ", "T")).getTime();
  return Number.isFinite(t) && Date.now() - t < STALE_MS;
}
