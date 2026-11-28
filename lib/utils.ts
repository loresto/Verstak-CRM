import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const RUB = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
  maximumFractionDigits: 0,
});

export function money(value: number | null | undefined) {
  return RUB.format(Math.round(Number(value) || 0));
}

export function digits(value: string | null | undefined) {
  return String(value || "").replace(/\D/g, "");
}

/** Телефон в виде +7 900 000-00-00 (для отображения). */
export function fmtPhone(value: string | null | undefined) {
  const d = digits(value).slice(-10);
  if (d.length !== 10) return value || "";
  return `+7 ${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6, 8)}-${d.slice(8)}`;
}

export function initials(name: string | null | undefined) {
  return String(name || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    // Array.from — по кодовым точкам: иначе эмодзи в имени разрезается пополам
    // (одиночный суррогат) и разметка сервера и клиента перестаёт совпадать.
    .map((s) => (Array.from(s)[0] || "").toUpperCase())
    .join("");
}

export function plate(value: string | null | undefined) {
  return String(value || "").toUpperCase().replace(/\s+/g, " ").trim();
}

/**
 * Путь для редиректа внутри приложения: только «/что-то».
 * Отсекает внешние и протокол-относительные адреса (`//evil.com`, `/\evil.com`),
 * чтобы параметр next не превращался в открытый редирект.
 */
export function safeInternalPath(value: string | null | undefined): string | null {
  const path = String(value || "").trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(path)) return null;
  return path;
}
