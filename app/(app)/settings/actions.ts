"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { randomInt } from "node:crypto";
import { db, sessions, sqlite, users } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { resolveBotUsername } from "@/lib/bot/profile";
import { setSettings } from "@/lib/settings";
import { logAction } from "@/lib/audit";
import { aiPing } from "@/lib/ai";
import { maxMe } from "@/lib/max";
import { digits } from "@/lib/utils";
import type { Result } from "@/app/(app)/clients/actions";

export async function saveOrg(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings?error=rights");
  setSettings({
    org_name: String(formData.get("org_name") || "").trim() || "Автосервис",
    org_full_name: String(formData.get("org_full_name") || "").trim(),
    org_phone: digits(String(formData.get("org_phone") || "")).slice(-10),
    org_address: String(formData.get("org_address") || "").trim(),
    org_city: String(formData.get("org_city") || "").trim(),
    org_email: String(formData.get("org_email") || "").trim(),
    org_site: String(formData.get("org_site") || "").trim(),
    org_director: String(formData.get("org_director") || "").trim(),
    org_director_position: String(formData.get("org_director_position") || "Директор").trim(),
  });
  logAction(user.id, "settings.org");
  revalidatePath("/settings");
  revalidatePath("/");
  redirect("/settings?saved=org");
}

export async function saveRequisites(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings?error=rights");
  const num = (key: string) => digits(String(formData.get(key) || ""));
  setSettings({
    org_legal_address: String(formData.get("org_legal_address") || "").trim(),
    org_inn: num("org_inn").slice(0, 12),
    org_kpp: num("org_kpp").slice(0, 9),
    org_ogrn: num("org_ogrn").slice(0, 15),
    org_ogrnip: num("org_ogrnip").slice(0, 15),
    org_okpo: num("org_okpo").slice(0, 10),
    org_bank: String(formData.get("org_bank") || "").trim(),
    org_bik: num("org_bik").slice(0, 9),
    org_account: num("org_account").slice(0, 20),
    org_corr_account: num("org_corr_account").slice(0, 20),
    org_tax_note: String(formData.get("org_tax_note") || "").trim(),
  });
  logAction(user.id, "settings.requisites");
  revalidatePath("/settings");
  redirect("/settings?tab=requisites&saved=req");
}

/** Оплата по СБП: номер приёма, банк, ссылка из приложения и где печатать QR. */
export async function savePay(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings?error=rights");
  const link = String(formData.get("pay_sbp_link") || "").trim().slice(0, 500);
  if (link && !/^https:\/\/[^\s]+$/i.test(link)) redirect("/settings?tab=general&error=paylink");
  setSettings({
    pay_sbp_phone: digits(String(formData.get("pay_sbp_phone") || "")).slice(-10),
    pay_sbp_bank: String(formData.get("pay_sbp_bank") || "").trim() || "Ozon Банк",
    pay_sbp_link: link,
    pay_qr_docs: formData.get("pay_qr_docs") ? "1" : "0",
  });
  logAction(user.id, "settings.pay", undefined, undefined, { docs: formData.get("pay_qr_docs") ? 1 : 0 });
  revalidatePath("/settings");
  revalidatePath("/documents");
  redirect("/settings?saved=pay");
}

export async function saveHours(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings?error=rights");
  setSettings({
    work_start: String(formData.get("work_start") || "09:00"),
    work_end: String(formData.get("work_end") || "20:00"),
    slot_min: String(formData.get("slot_min") || "30"),
    default_duration: String(formData.get("default_duration") || "60"),
  });
  logAction(user.id, "settings.hours");
  revalidatePath("/settings");
  redirect("/settings?saved=hours");
}

/** Число постов и пороги ТО — в интерфейсе, а не в коде. */
export async function saveServiceLimits(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings?error=rights");
  const posts = String(formData.get("posts") || "")
    .split(/[,\s]+/)
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0 && n <= 20);
  const rawDiscount = Number(formData.get("max_discount_pct"));
  setSettings({
    posts: [...new Set(posts)].sort((a, b) => a - b).join(",") || "1,2",
    maint_km: String(Math.max(1000, Number(formData.get("maint_km")) || 10000)),
    maint_months: String(Math.min(60, Math.max(1, Number(formData.get("maint_months")) || 12))),
    // Пустое поле — прежний лимит 10%, а не нулевая скидка для всех.
    max_discount_pct: String(
      Number.isFinite(rawDiscount) ? Math.min(100, Math.max(0, rawDiscount)) : 10
    ),
  });
  logAction(user.id, "settings.limits");
  revalidatePath("/settings");
  revalidatePath("/bookings");
  redirect("/settings?saved=limits");
}

export async function savePublic(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings?error=rights");
  const url = String(formData.get("public_url") || "").trim().replace(/\/+$/, "");
  if (url && !/^https?:\/\/[^\s]+$/i.test(url)) redirect("/settings?tab=general&error=url");
  const maps = String(formData.get("org_maps_url") || "").trim();
  if (maps && !/^https?:\/\/[^\s]+$/i.test(maps)) redirect("/settings?tab=general&error=url");
  setSettings({
    public_url: url,
    org_maps_url: maps,
    online_booking: String(formData.get("online_booking") || "1") === "0" ? "0" : "1",
  });
  logAction(user.id, "settings.public");
  revalidatePath("/settings");
  redirect("/settings?tab=general&saved=public");
}

export async function savePrint(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings?error=rights");
  const printer = String(formData.get("print_printer") || "").trim().slice(0, 120);
  const printerA4 = String(formData.get("print_printer_a4") || "").trim().slice(0, 120);
  setSettings({ print_printer: printer, print_printer_a4: printerA4 });
  logAction(user.id, "settings.print", undefined, undefined, { printer, printerA4 });
  revalidatePath("/settings");
  redirect("/settings?saved=print");
}

export async function saveAI(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings?error=rights");
  const patch: Record<string, string> = {
    ai_base_url: String(formData.get("ai_base_url") || "").trim(),
    ai_model: String(formData.get("ai_model") || "").trim(),
  };
  const key = String(formData.get("ai_key") || "").trim();
  if (key) patch.ai_key = key;
  setSettings(patch);
  logAction(user.id, "settings.ai", undefined, undefined, { model: patch.ai_model });
  revalidatePath("/settings");
  redirect("/settings?saved=ai");
}

export async function testAI(): Promise<{ ok: boolean; model: string; error?: string }> {
  await requireUser();
  return aiPing();
}

const userSchema = z.object({
  name: z.string().trim().min(2, "Укажите имя").max(100),
  login: z.string().trim().min(3, "Логин от 3 символов").max(40).regex(/^[a-z0-9._-]+$/i, "Логин: латиница, цифры, ._-"),
  password: z.string().min(8, "Пароль от 8 символов").max(100),
  role: z.enum(["admin", "manager", "master"]),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
});

export async function createUser(formData: FormData): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Добавляет администратор" };
  const parsed = userSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const v = parsed.data;

  const busy = db.select({ id: users.id }).from(users).where(eq(users.login, v.login.toLowerCase())).get();
  if (busy) return { ok: false, error: "Такой логин уже занят" };

  const r = db
    .insert(users)
    .values({
      name: v.name,
      login: v.login.toLowerCase(),
      passwordHash: await bcrypt.hash(v.password, 10),
      role: v.role,
      phone: v.phone ? digits(v.phone).slice(-10) : null,
      color: ["#5b5bd6", "#0ea5e9", "#16a34a", "#d97706", "#db2777"][Math.floor(Math.random() * 5)],
    })
    .returning({ id: users.id })
    .get();

  logAction(user.id, "user.create", "user", r.id, { login: v.login, role: v.role });
  revalidatePath("/settings");
  return { ok: true, id: r.id };
}

const editSchema = z.object({
  name: z.string().trim().min(2, "Укажите имя").max(100),
  login: z.string().trim().min(3, "Логин от 3 символов").max(40).regex(/^[a-z0-9._-]+$/i, "Логин: латиница, цифры, ._-"),
  password: z.string().max(100).optional().or(z.literal("")),
  role: z.enum(["admin", "manager", "master"]),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  color: z.string().trim().max(20).optional().or(z.literal("")),
  pay_percent: z.coerce.number().min(0).max(100).optional().or(z.literal(0)),
});

export async function updateUser(id: number, formData: FormData): Promise<Result> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Меняет администратор" };
  const parsed = editSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const v = parsed.data;

  const target = db.select().from(users).where(eq(users.id, id)).get();
  if (!target) return { ok: false, error: "Сотрудник не найден" };
  if (id === me.id && v.role !== "admin") {
    return { ok: false, error: "Нельзя снять права администратора с себя" };
  }

  const busy = db.select({ id: users.id }).from(users).where(eq(users.login, v.login.toLowerCase())).get();
  if (busy && busy.id !== id) return { ok: false, error: "Такой логин уже занят" };
  if (v.password && v.password.length < 4) return { ok: false, error: "Пароль от 4 символов" };

  const patch: Record<string, string | number | null> = {
    name: v.name,
    login: v.login.toLowerCase(),
    role: v.role,
    phone: v.phone ? digits(v.phone).slice(-10) : null,
  };
  if (v.color) patch.color = v.color;
  if (v.password) patch.passwordHash = await bcrypt.hash(v.password, 10);
  if (v.role === "master") patch.payPercent = Number(v.pay_percent) || 0;
  else patch.payPercent = 0;

  db.update(users).set(patch as never).where(eq(users.id, id)).run();
  logAction(me.id, "user.update", "user", id, { login: v.login, role: v.role });
  revalidatePath("/settings");
  revalidatePath("/bookings");
  return { ok: true, id };
}

export async function setUserActive(id: number, active: boolean): Promise<Result> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Меняет администратор" };
  if (id === me.id) return { ok: false, error: "Нельзя отключить себя" };
  db.update(users).set({ active: active ? 1 : 0 }).where(eq(users.id, id)).run();
  logAction(me.id, active ? "user.enable" : "user.disable", "user", id);
  revalidatePath("/settings");
  return { ok: true };
}

export async function resetUserPassword(id: number, password: string): Promise<Result> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Меняет администратор" };
  if (password.length < 8) return { ok: false, error: "Пароль от 8 символов" };
  db.update(users).set({ passwordHash: await bcrypt.hash(password, 10) }).where(eq(users.id, id)).run();
  logAction(me.id, "user.password", "user", id);
  return { ok: true };
}

/** Отзывы, несколько администраторов бота и дайджесты. */
export async function saveBotExtras(formData: FormData) {
  const me = await requireUser();
  if (me.role !== "admin") redirect("/settings?error=rights");
  const ids = String(formData.get("bot_admin_max_ids") || "")
    .split(/[,\s]+/)
    .map((v) => v.trim())
    .filter((v) => /^\d{5,}$/.test(v));
  setSettings({
    review_url: String(formData.get("review_url") || "").trim().slice(0, 300),
    bot_admin_max_ids: [...new Set(ids)].join(","),
    digest_morning: formData.get("digest_morning") ? "1" : "0",
    digest_weekly: formData.get("digest_weekly") ? "1" : "0",
  });
  logAction(me.id, "settings.bot_extras");
  revalidatePath("/settings");
}

/* ── Привязка сотрудника к MAX ── */

const CODE_ALPHABET = "ACDEFGHJKLMNPQRSTUVWXYZ23456789";

function staffCode(): string {
  let out = "";
  for (let i = 0; i < 6; i += 1) out += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  return out;
}

function localDateTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export type StaffCodeResult =
  | { ok: true; code: string; link: string; qr: string; expiresAt: string }
  | { ok: false; error: string };

/** Одноразовый код и ссылка на бота: мастер открывает её в MAX и получает меню мастера. */
export async function createStaffMaxCode(userId: number): Promise<StaffCodeResult> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Привязывает администратор" };

  const target = db.select().from(users).where(eq(users.id, userId)).get();
  if (!target) return { ok: false, error: "Сотрудник не найден" };
  if (target.maxId) return { ok: false, error: "MAX уже привязан — сначала отвяжите" };

  const code = staffCode();
  const expiresAt = localDateTime(new Date(Date.now() + 15 * 60 * 1000));
  sqlite.prepare("DELETE FROM staff_link_codes WHERE user_id = ?").run(userId);
  sqlite
    .prepare("INSERT INTO staff_link_codes (code, user_id, expires_at) VALUES (?,?,?)")
    .run(code, userId, expiresAt);
  logAction(me.id, "user.max_code", "user", userId, { code });

  // Ник бота ≠ отображаемое имя: у бизнес-ботов он вида id<ИНН>_bot.
  // Поэтому всегда берём username из MAX API, а сохранённое значение — только запасной вариант.
  const username = await resolveBotUsername();
  if (!username) {
    sqlite.prepare("DELETE FROM staff_link_codes WHERE user_id = ?").run(userId);
    return { ok: false, error: "Не удалось узнать ник бота в MAX. Проверьте токен на странице «MAX-бот»." };
  }
  const link = `https://max.ru/${username}?start=staff_${code}`;
  // QR ведёт на ту же ссылку: мастер наводит камеру — MAX открывает бота и привязывает профиль.
  // Генератор грузим динамически, чтобы библиотека не попадала в клиентский бандл.
  const QRCode = (await import("qrcode")).default;
  const qr = await QRCode.toDataURL(link, { margin: 1, width: 420, errorCorrectionLevel: "M" });
  return { ok: true, code, link, qr, expiresAt };
}

export async function unlinkStaffMax(userId: number): Promise<Result> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Отвязывает администратор" };
  db.update(users).set({ maxId: null }).where(eq(users.id, userId)).run();
  sqlite.prepare("DELETE FROM staff_link_codes WHERE user_id = ?").run(userId);
  logAction(me.id, "user.max_unlink", "user", userId);
  revalidatePath("/settings");
  revalidatePath("/bot");
  return { ok: true };
}

/** Выйти на всех устройствах: удаляем все сессии пользователя. */
export async function signOutEverywhere() {
  const me = await requireUser();
  db.delete(sessions).where(eq(sessions.userId, me.id)).run();
  logAction(me.id, "user.sessions_revoke", "user", me.id);
  redirect("/login");
}

export async function changeMyPassword(formData: FormData) {
  const me = await requireUser();
  const current = String(formData.get("current") || "");
  const next = String(formData.get("next") || "");
  const row = db.select().from(users).where(eq(users.id, me.id)).get();
  if (!row || !(await bcrypt.compare(current, row.passwordHash))) {
    redirect("/settings?error=password");
  }
  if (next.length < 8) redirect("/settings?error=short");
  db.update(users).set({ passwordHash: await bcrypt.hash(next, 10) }).where(eq(users.id, me.id)).run();
  logAction(me.id, "user.self_password", "user", me.id);
  redirect("/settings?saved=password");
}
