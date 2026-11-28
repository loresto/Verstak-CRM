"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { maxSend } from "@/lib/max";
import { logAction } from "@/lib/audit";
import { maintenanceList } from "@/lib/maintenance";
import { fmtPhone } from "@/lib/utils";
import type { Result } from "@/app/(app)/clients/actions";

async function sendOne(vehicleId: number, actorId: number | null): Promise<Result> {
  const s = readSettings(["org_name", "org_phone", "org_address"]);
  const v = sqlite
    .prepare(
      `SELECT v.id, v.plate, v.make, v.model, c.name AS client_name, c.phone, l.max_user_id,
              (SELECT MAX(o.mileage) FROM orders o WHERE o.vehicle_id=v.id AND o.mileage IS NOT NULL) AS last_mileage,
              (SELECT MAX(date(o.closed_at)) FROM orders o WHERE o.vehicle_id=v.id AND o.status='closed') AS last_visit
       FROM vehicles v
       JOIN clients c ON c.id = v.client_id
       LEFT JOIN bot_links l ON l.phone = c.phone
       WHERE v.id = ?`
    )
    .get(vehicleId) as
    | {
        id: number;
        plate: string;
        make: string | null;
        model: string | null;
        client_name: string;
        phone: string;
        max_user_id: string | null;
        last_mileage: number | null;
        last_visit: string | null;
      }
    | undefined;
  if (!v) return { ok: false, error: "Автомобиль не найден" };
  if (!v.max_user_id) {
    return { ok: false, error: `${v.client_name}: нет привязки к MAX (${fmtPhone(v.phone)})` };
  }

  const car = [v.make, v.model].filter(Boolean).join(" ") || "автомобиль";
  const last = v.last_visit
    ? ` Последний визит: ${v.last_visit.split("-").reverse().join(".")}${v.last_mileage ? `, ${v.last_mileage.toLocaleString("ru-RU")} км` : ""}.`
    : "";
  const text =
    `${v.client_name.split(" ")[0]}, здравствуйте! Пора на плановое ТО: ${car} ${v.plate}.${last}\n` +
    `Запишитесь удобным способом${s.org_phone ? `: ${s.org_phone}` : "."}` +
    `${s.org_address ? ` Адрес: ${s.org_address}.` : ""} «${s.org_name || "Автосервис"}»`;

  const res = await maxSend(null, v.max_user_id, text);
  sqlite
    .prepare("INSERT INTO maintenance_log (vehicle_id, kind, status) VALUES (?, 'to', ?)")
    .run(vehicleId, res.ok ? "sent" : "error");
  if (!res.ok) {
    return { ok: false, error: res.error || `HTTP ${res.status}` };
  }
  try {
    sqlite
      .prepare("INSERT INTO bot_messages (chat_id, direction, text) VALUES (?,?,?)")
      .run(v.max_user_id, "out", text.slice(0, 2000));
  } catch {
    /* журнал не критичен */
  }
  logAction(actorId, "maintenance.send", "vehicle", vehicleId);
  return { ok: true };
}

export async function sendMaintenanceNudge(vehicleId: number): Promise<Result> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Только администратор" };
  const res = await sendOne(Number(vehicleId), me.id);
  revalidatePath("/maintenance");
  return res;
}

export async function sendMaintenanceAll(): Promise<Result & { sent?: number; failed?: number }> {
  const me = await requireUser();
  if (me.role !== "admin") redirect("/maintenance?error=rights");
  const monthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const rows = maintenanceList()
    .filter(
      (r) =>
        r.due &&
        r.max_user_id &&
        (!r.last_nudge || new Date(`${r.last_nudge.replace(" ", "T")}`).getTime() < monthAgo)
    )
    .slice(0, 30);

  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    const res = await sendOne(r.vehicle_id, me.id);
    if (res.ok) sent++;
    else failed++;
  }
  revalidatePath("/maintenance");
  return { ok: true, sent, failed };
}
