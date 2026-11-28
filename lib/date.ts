const MONTHS_SHORT = [
  "янв", "фев", "мар", "апр", "мая", "июн",
  "июл", "авг", "сен", "окт", "ноя", "дек",
];
const MONTHS = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];
const WEEKDAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];

function parse(value: string | null | undefined): Date | null {
  if (!value) return null;
  const iso = value.replace(" ", "T");
  const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(value: string | null | undefined) {
  const d = parse(value);
  if (!d) return "—";
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
}

export function fmtDateTime(value: string | null | undefined) {
  const d = parse(value);
  if (!d) return "—";
  return `${fmtDate(value)} ${fmtTime(value)}`;
}

export function fmtTime(value: string | null | undefined) {
  const d = parse(value);
  if (!d) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function fmtDayLong(value: string) {
  const d = parse(value);
  if (!d) return value;
  return `${WEEKDAYS[(d.getDay() + 6) % 7]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function fmtMonth(value: string) {
  const d = parse(value);
  if (!d) return value;
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function isoDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function isoDateTime(d: Date) {
  return `${isoDate(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function addDays(d: Date, days: number) {
  const c = new Date(d);
  c.setDate(c.getDate() + days);
  return c;
}

export function startOfWeek(d: Date) {
  const c = new Date(d);
  const shift = (c.getDay() + 6) % 7;
  c.setDate(c.getDate() - shift);
  c.setHours(0, 0, 0, 0);
  return c;
}

export function fromIsoDate(value: string | null | undefined, fallback = new Date()) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const d = new Date(value + "T00:00:00");
  return Number.isNaN(d.getTime()) ? fallback : d;
}

export function minutesOf(value: string) {
  const d = parse(value);
  return d ? d.getHours() * 60 + d.getMinutes() : 0;
}

export function monthStart(now = new Date()) {
  return isoDate(new Date(now.getFullYear(), now.getMonth(), 1));
}

export function todayISO() {
  return isoDate(new Date());
}

export { WEEKDAYS, MONTHS, MONTHS_SHORT };
