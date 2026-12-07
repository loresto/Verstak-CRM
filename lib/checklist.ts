import "server-only";
import { sqlite } from "@/lib/db";
import { QUALITY_ITEMS } from "@/lib/constants";

export { QUALITY_ITEMS };

export type QualityKey = (typeof QUALITY_ITEMS)[number]["key"];

export function checklistDone(orderId: number): string[] {
  const rows = sqlite
    .prepare("SELECT item FROM order_checklist WHERE order_id = ?")
    .all(orderId) as { item: string }[];
  return rows.map((r) => r.item);
}

export function checklistComplete(orderId: number): boolean {
  const done = new Set(checklistDone(orderId));
  return QUALITY_ITEMS.every((i) => done.has(i.key));
}
