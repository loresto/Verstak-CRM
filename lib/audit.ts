import { db, auditLog } from "@/lib/db";

export function logAction(
  userId: number | null,
  action: string,
  entity?: string,
  entityId?: number,
  meta?: unknown
) {
  try {
    db.insert(auditLog)
      .values({
        userId,
        action,
        entity: entity ?? null,
        entityId: entityId ?? null,
        meta: meta === undefined ? null : JSON.stringify(meta).slice(0, 2000),
      })
      .run();
  } catch {
    // журнал не должен ломать основную операцию
  }
}
