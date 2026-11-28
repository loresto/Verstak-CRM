"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, verifyLogin } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { clearLoginFailures, loginGate, noteLoginFailure } from "@/lib/login-guard";
import { safeInternalPath } from "@/lib/utils";

/** IP клиента: есть только когда приложение стоит за прокси, иначе пусто. */
async function clientIp() {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "";
  return forwarded.trim();
}

export async function loginAction(formData: FormData) {
  const login = String(formData.get("login") || "").trim();
  const password = String(formData.get("password") || "");
  // Редирект только внутрь приложения: `//evil.com` отсекается.
  const next = safeInternalPath(formData.get("next")?.toString());
  const ip = await clientIp();

  if (!login || !password) redirect("/login?error=empty");

  // Перебор пароля: после серии неудач логин временно блокируется.
  const gate = loginGate(login, ip);
  if (gate.blocked) {
    logAction(null, "login_blocked", "user", undefined, { login, ip, fails: gate.loginFails });
    redirect(`/login?error=locked&wait=${gate.waitMin}`);
  }

  const user = await verifyLogin(login, password);
  if (!user) {
    noteLoginFailure(login, ip);
    logAction(null, "login_failed", "user", undefined, { login, ip });
    redirect(`/login?error=1&login=${encodeURIComponent(login)}`);
  }

  clearLoginFailures(login, ip);
  await createSession(user.id);
  logAction(user.id, "login", "user", user.id);
  const target = next && next !== "/" ? next : user.role === "master" ? "/work" : "/";
  redirect(target);
}
