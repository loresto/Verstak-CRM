import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { db, sessions, users } from "@/lib/db";

export const SESSION_COOKIE = "crm3_session";
const WEEK = 60 * 60 * 24 * 7;

export type SessionUser = {
  id: number;
  name: string;
  login: string;
  role: "admin" | "manager" | "master";
};

/** Приёмщик и администратор ведут операции; настройки и деньги владельца — только admin. */
export function canManage(role: SessionUser["role"] | string): boolean {
  return role === "admin" || role === "manager";
}

export async function verifyLogin(login: string, password: string) {
  const row = db
    .select()
    .from(users)
    .where(and(eq(users.login, login.trim().toLowerCase()), eq(users.active, 1)))
    .get();
  if (!row) return null;
  const ok = await bcrypt.compare(password, row.passwordHash);
  return ok ? row : null;
}

export async function createSession(userId: number) {
  // Просроченные сессии не храним: вход заодно подчищает таблицу.
  db.delete(sessions).where(lt(sessions.expiresAt, Date.now())).run();
  const token = crypto.randomBytes(32).toString("hex");
  db.insert(sessions)
    .values({ token, userId, expiresAt: Date.now() + WEEK * 1000 })
    .run();
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production" && process.env.CRM_HTTPS === "1",
    maxAge: WEEK,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) db.delete(sessions).where(eq(sessions.token, token)).run();
  jar.delete(SESSION_COOKIE);
}

/** Текущий пользователь; один запрос — один SELECT (кэш React). */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = db
    .select({
      id: users.id,
      name: users.name,
      login: users.login,
      role: users.role,
      active: users.active,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.token, token), gt(sessions.expiresAt, Date.now())))
    .get();
  if (!row || !row.active) return null;
  return { id: row.id, name: row.name, login: row.login, role: row.role };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) throw new Error("UNAUTHORIZED");
  return user;
}

/** Действие только для администратора: проверка на сервере, а не в меню. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") throw new Error("FORBIDDEN");
  return user;
}

/** Действие администратора или приёмщика: записи, клиенты, наряды, касса. */
export async function requireStaff(): Promise<SessionUser> {
  const user = await requireUser();
  if (!canManage(user.role)) throw new Error("FORBIDDEN");
  return user;
}

export async function isAdmin() {
  const user = await currentUser();
  return user?.role === "admin";
}

export async function isStaff() {
  const user = await currentUser();
  return canManage(user?.role ?? "");
}
