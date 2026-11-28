import "server-only";
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";

export type MaintenanceRow = {
  vehicle_id: number;
  plate: string;
  make: string | null;
  model: string | null;
  mileage: number | null;
  client_id: number;
  client_name: string;
  phone: string;
  max_user_id: string | null;
  last_visit: string | null;
  last_mileage: number | null;
  km_since: number | null;
  months_since: number | null;
  due: boolean;
  reason: string;
  last_nudge: string | null;
};

/** Машины, которым пора на плановое ТО: пробег с последнего визита или срок. */
export function maintenanceList(): MaintenanceRow[] {
  const s = readSettings(["maint_km", "maint_months"]);
  const kmLimit = Math.max(1000, Number(s.maint_km) || 10000);
  const monthsLimit = Math.max(1, Number(s.maint_months) || 12);

  const rows = sqlite
    .prepare(
      `SELECT v.id AS vehicle_id, v.plate, v.make, v.model, v.mileage,
              c.id AS client_id, c.name AS client_name, c.phone, l.max_user_id,
              (SELECT MAX(date(o.closed_at)) FROM orders o
                 WHERE o.vehicle_id = v.id AND o.status = 'closed') AS last_visit,
              (SELECT MAX(o.mileage) FROM orders o
                 WHERE o.vehicle_id = v.id AND o.mileage IS NOT NULL) AS last_mileage,
              (SELECT MAX(m.sent_at) FROM maintenance_log m WHERE m.vehicle_id = v.id) AS last_nudge
       FROM vehicles v
       JOIN clients c ON c.id = v.client_id
       LEFT JOIN bot_links l ON l.phone = c.phone
       WHERE EXISTS (SELECT 1 FROM orders o WHERE o.vehicle_id = v.id AND o.status = 'closed')
       ORDER BY COALESCE(last_visit, '') ASC`
    )
    .all() as {
    vehicle_id: number;
    plate: string;
    make: string | null;
    model: string | null;
    mileage: number | null;
    client_id: number;
    client_name: string;
    phone: string;
    max_user_id: string | null;
    last_visit: string | null;
    last_mileage: number | null;
    last_nudge: string | null;
  }[];

  const now = new Date();
  return rows
    .map((r) => {
      const currentMileage = r.mileage ?? r.last_mileage;
      const kmSince =
        currentMileage != null && r.last_mileage != null
          ? Math.max(0, currentMileage - r.last_mileage)
          : null;
      let monthsSince: number | null = null;
      if (r.last_visit) {
        const d = new Date(`${r.last_visit}T00:00:00`);
        if (!Number.isNaN(d.getTime())) {
          monthsSince = Math.max(
            0,
            (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth())
          );
        }
      }
      const byKm = kmSince != null && kmSince >= kmLimit;
      const byDate = monthsSince != null && monthsSince >= monthsLimit;
      const reason = byKm
        ? `пробег +${kmSince!.toLocaleString("ru-RU")} км`
        : byDate
          ? `последний визит ${monthsSince} мес. назад`
          : "";
      return {
        ...r,
        km_since: kmSince,
        months_since: monthsSince,
        due: byKm || byDate,
        reason,
      };
    })
    .sort((a, b) => Number(b.due) - Number(a.due) || (b.km_since ?? 0) - (a.km_since ?? 0));
}

export function maintenanceLimits() {
  const s = readSettings(["maint_km", "maint_months"]);
  return {
    km: Math.max(1000, Number(s.maint_km) || 10000),
    months: Math.max(1, Number(s.maint_months) || 12),
  };
}
