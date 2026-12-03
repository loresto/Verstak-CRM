import "server-only";
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { addDays, fmtDayLong, isoDate, minutesOf } from "@/lib/date";
import type { FreeSlot } from "@/lib/types";

/** Запасной список, если настройка «posts» пустая или битая. */
export const POSTS = [1, 2];
export type { FreeSlot };

/** Посты сервиса из настроек: «1,2,3» → [1,2,3]. */
export function postsFromSettings(): number[] {
  const raw = readSettings(["posts"]).posts || POSTS.join(",");
  const list = raw
    .split(/[,\s]+/)
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0 && n <= 20);
  return list.length ? [...new Set(list)].sort((a, b) => a - b) : POSTS;
}

type BusyRow = { start_at: string; duration: number; post: number; master_id: number | null };

function overlaps(aStart: number, aDur: number, bStart: number, bDur: number) {
  return aStart < bStart + bDur && aStart + aDur > bStart;
}

function hhmm(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function parseTime(value: string, fallback: number) {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || "").trim());
  if (!m) return fallback;
  return Math.min(23 * 60 + 59, Number(m[1]) * 60 + Number(m[2]));
}

/**
 * Свободные окна под запись заданной длительности.
 * Учитывает часы работы, занятость поста и занятость мастера.
 */
export function findFreeSlots(opts: {
  duration?: number;
  post?: number;
  masterId?: number | null;
  from?: string;
  days?: number;
  limit?: number;
} = {}): FreeSlot[] {
  const s = readSettings(["work_start", "work_end", "slot_min"]);
  const duration = Math.min(600, Math.max(5, Number(opts.duration) || 60));
  const step = Math.min(60, Math.max(5, Number(s.slot_min) || 30));
  const days = Math.min(30, Math.max(1, Number(opts.days) || 7));
  const limit = Math.min(60, Math.max(1, Number(opts.limit) || 12));
  const workStart = parseTime(s.work_start, 9 * 60);
  const workEnd = parseTime(s.work_end, 20 * 60);

  const from = opts.from && /^\d{4}-\d{2}-\d{2}$/.test(opts.from)
    ? new Date(`${opts.from}T00:00:00`)
    : new Date();
  const fromIso = isoDate(from);
  const toIso = isoDate(addDays(from, days));

  const rows = sqlite
    .prepare(
      `SELECT start_at, duration, post, master_id FROM bookings
       WHERE start_at >= ? AND start_at < ? AND status NOT IN ('canceled','no_show')`
    )
    .all(`${fromIso}T00:00`, `${toIso}T00:00`) as BusyRow[];

  // Машина в работе занимает пост не только на время записи, но и на все следующие дни,
  // пока наряд не закрыт: на подъёмнике стоит разобранный автомобиль.
  const activeOrders = sqlite
    .prepare(
      `SELECT b.post, b.master_id, substr(b.start_at, 1, 10) AS day
       FROM orders o JOIN bookings b ON b.id = o.booking_id
       WHERE o.status IN ('new','in_progress','waiting','ready')`
    )
    .all() as { post: number; master_id: number | null; day: string }[];

  const byDay = new Map<string, BusyRow[]>();
  for (const r of rows) {
    const day = r.start_at.slice(0, 10);
    const list = byDay.get(day) ?? [];
    list.push(r);
    byDay.set(day, list);
  }

  const now = new Date();
  const todayIso = isoDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const out: FreeSlot[] = [];

  const posts = postsFromSettings();

  for (let d = 0; d < days && out.length < limit; d++) {
    const date = isoDate(addDays(from, d));
    const busy = byDay.get(date) ?? [];
    const earliest = date === todayIso ? Math.max(workStart, nowMinutes + 15) : workStart;
    // Пост и мастер, занятые незакрытым нарядом с этого дня и раньше.
    const heldPosts = new Set(activeOrders.filter((o) => o.day <= date).map((o) => o.post));
    const heldMasters = new Set(
      activeOrders.filter((o) => o.day <= date && o.master_id).map((o) => o.master_id as number)
    );

    for (let m = workStart; m + duration <= workEnd && out.length < limit; m += step) {
      if (m < earliest) continue;
      const postOk = (post: number) =>
        !heldPosts.has(post) &&
        !busy.some((b) => b.post === post && overlaps(m, duration, minutesOf(b.start_at), b.duration));
      const masterOk = (masterId: number) =>
        !heldMasters.has(masterId) &&
        !busy.some(
          (b) => b.master_id === masterId && overlaps(m, duration, minutesOf(b.start_at), b.duration)
        );

      if (opts.post) {
        if (!postOk(opts.post)) continue;
        if (opts.masterId && !masterOk(opts.masterId)) continue;
        out.push({ date, time: hhmm(m), post: opts.post, startAt: `${date}T${hhmm(m)}` });
        continue;
      }

      const post = posts.find(postOk);
      if (!post) continue;
      if (opts.masterId && !masterOk(opts.masterId)) continue;
      out.push({ date, time: hhmm(m), post, startAt: `${date}T${hhmm(m)}` });
    }
  }

  return out;
}

/** Ближайшее свободное окно одной строкой — для подсказки при конфликте. */
export function nearestSlotHint(opts: {
  duration: number;
  post?: number;
  masterId?: number | null;
}): string {
  const [slot] = findFreeSlots({ ...opts, days: 14, limit: 1 });
  if (!slot) return "";
  return ` Ближайшее свободное окно: ${fmtDayLong(slot.date)}, ${slot.time} (пост ${slot.post}).`;
}
