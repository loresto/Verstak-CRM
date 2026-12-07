import { fmtDate, isoDate, startOfWeek, todayISO } from "@/lib/date";

/** Пресеты периода аналитики. */
export type PeriodPreset = "week" | "month" | "quarter" | "year" | "all" | "custom";

export type Period = {
  preset: PeriodPreset;
  from: string;
  to: string;
  /** Предыдущий период той же длины — для сравнения. Для «Всё время» его нет. */
  prevFrom: string | null;
  prevTo: string | null;
  label: string;
  compareLabel: string | null;
};

export const PERIOD_PRESETS: { value: PeriodPreset; label: string }[] = [
  { value: "week", label: "Неделя" },
  { value: "month", label: "Месяц" },
  { value: "quarter", label: "Квартал" },
  { value: "year", label: "Год" },
  { value: "all", label: "Всё время" },
];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const ALL_FROM = "2000-01-01";

export function addDaysISO(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

function addMonthsISO(iso: string, months: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const first = new Date(y, m - 1 + months, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  first.setDate(Math.min(d, lastDay));
  return isoDate(first);
}

export function diffDays(from: string, to: string) {
  const a = new Date(`${from}T12:00:00`).getTime();
  const b = new Date(`${to}T12:00:00`).getTime();
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1);
}

function equalPrev(from: string, to: string) {
  const prevTo = addDaysISO(from, -1);
  const prevFrom = addDaysISO(prevTo, -(diffDays(from, to) - 1));
  return { prevFrom, prevTo };
}

export function resolvePeriod(params: {
  preset?: string;
  from?: string;
  to?: string;
}): Period {
  const today = todayISO();
  const now = new Date(`${today}T12:00:00`);

  const customFrom = ISO_DATE.test(params.from || "") ? (params.from as string) : null;
  const customTo = ISO_DATE.test(params.to || "") ? (params.to as string) : null;
  const hasCustom = Boolean(customFrom && customTo);
  const preset: PeriodPreset =
    hasCustom && (!params.preset || params.preset === "custom")
      ? "custom"
      : (["week", "month", "quarter", "year", "all"].includes(params.preset || "")
          ? (params.preset as PeriodPreset)
          : "month");

  if (preset === "all") {
    return {
      preset,
      from: ALL_FROM,
      to: today,
      prevFrom: null,
      prevTo: null,
      label: "Всё время",
      compareLabel: null,
    };
  }

  if (preset === "custom" && customFrom && customTo) {
    const from = customFrom <= customTo ? customFrom : customTo;
    const to = customFrom <= customTo ? customTo : customFrom;
    const { prevFrom, prevTo } = equalPrev(from, to);
    return {
      preset,
      from,
      to,
      prevFrom,
      prevTo,
      label: from === to ? fmtDate(from) : `${fmtDate(from)} — ${fmtDate(to)}`,
      compareLabel: `прошлый период ${fmtDate(prevFrom)} — ${fmtDate(prevTo)}`,
    };
  }

  const monthStart = (m: number) => isoDate(new Date(now.getFullYear(), m, 1));
  const starts: Record<Exclude<PeriodPreset, "all" | "custom">, { from: string; prev: number; jump: "days" | "months" }> = {
    week: { from: isoDate(startOfWeek(now)), prev: -7, jump: "days" },
    month: { from: monthStart(now.getMonth()), prev: -1, jump: "months" },
    quarter: { from: monthStart(Math.floor(now.getMonth() / 3) * 3), prev: -3, jump: "months" },
    year: { from: isoDate(new Date(now.getFullYear(), 0, 1)), prev: -12, jump: "months" },
  };
  const cfg = starts[preset as Exclude<PeriodPreset, "all" | "custom">];
  const from = cfg.from;
  const to = today;
  const prevFrom = cfg.jump === "days" ? addDaysISO(from, cfg.prev) : addMonthsISO(from, cfg.prev);
  const prevTo = cfg.jump === "days" ? addDaysISO(to, cfg.prev) : addMonthsISO(to, cfg.prev);
  return {
    preset,
    from,
    to,
    prevFrom,
    prevTo,
    label: from === to ? fmtDate(from) : `${fmtDate(from)} — ${fmtDate(to)}`,
    compareLabel: `прошлый период ${fmtDate(prevFrom)} — ${fmtDate(prevTo)}`,
  };
}
