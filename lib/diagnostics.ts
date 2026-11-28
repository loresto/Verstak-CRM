import { DIAG_ITEMS } from "@/lib/diagnostics-data";

export type DiagVerdict = "" | "ok" | "attention" | "replace";

export type DiagMark = {
  l: DiagVerdict;
  r: DiagVerdict;
  note?: string;
  /** Отмеченные признаки узла: «подтёки», «стук» и т. д. */
  signs?: string[];
};

export type DiagMarks = Record<string, DiagMark>;

export const VERDICTS: { value: Exclude<DiagVerdict, "">; label: string; short: string }[] = [
  { value: "ok", label: "Норма", short: "OK" },
  { value: "attention", label: "Внимание", short: "Вним." },
  { value: "replace", label: "Замена", short: "Замена" },
];

const VERDICT_VALUES = new Set<string>(VERDICTS.map((v) => v.value));
const ITEM_KEYS = new Set(DIAG_ITEMS.map((i) => i.key));
const ITEM_BY_KEY = new Map(DIAG_ITEMS.map((i) => [i.key, i]));

/** Не доверяем JSON из базы: оставляем только известные узлы и допустимые отметки. */
export function parseMarks(raw: string | null | undefined): DiagMarks {
  if (!raw) return {};
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    const out: DiagMarks = {};
    for (const [key, value] of Object.entries(data)) {
      if (!ITEM_KEYS.has(key) || !value || typeof value !== "object") continue;
      const v = value as Record<string, unknown>;
      const l = typeof v.l === "string" && VERDICT_VALUES.has(v.l) ? (v.l as DiagVerdict) : "";
      const r = typeof v.r === "string" && VERDICT_VALUES.has(v.r) ? (v.r as DiagVerdict) : "";
      const note = typeof v.note === "string" ? v.note.slice(0, 300) : "";
      const allowed = new Set(ITEM_BY_KEY.get(key)?.signs || []);
      const signs = Array.isArray(v.signs)
        ? [...new Set(v.signs.filter((s): s is string => typeof s === "string" && allowed.has(s)))]
        : [];
      if (l || r || note || signs.length) out[key] = { l, r, note, signs };
    }
    return out;
  } catch {
    return {};
  }
}

export function diagnosticStats(marks: DiagMarks) {
  let checked = 0;
  let attention = 0;
  let replace = 0;
  let symptoms = 0;
  for (const key of ITEM_KEYS) {
    const m = marks[key];
    if (!m) continue;
    symptoms += m.signs?.length || 0;
    for (const side of [m.l, m.r]) {
      if (!side) continue;
      checked++;
      if (side === "attention") attention++;
      if (side === "replace") replace++;
    }
  }
  return { checked, total: ITEM_KEYS.size * 2, attention, replace, symptoms };
}

export function emptyMarks(): DiagMarks {
  return {};
}
