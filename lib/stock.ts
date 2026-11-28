/**
 * Склад: списание запчастей по отмеченным работам и контроль остатков.
 */
import { sqlite } from "@/lib/db";

export type PartStock = { id: number; name: string; stock: number; min_qty: number; supplier: string | null; ordered_at: string | null };

/** Изменяет остаток по позиции наряда (kind='part' с привязкой к складу). */
export function adjustStockForItem(itemId: number, sign: 1 | -1): PartStock | null {
  const item = sqlite
    .prepare("SELECT kind, ref_id, qty FROM order_items WHERE id = ?")
    .get(itemId) as { kind: string; ref_id: number | null; qty: number } | undefined;
  if (!item || item.kind !== "part" || !item.ref_id) return null;

  sqlite
    .prepare("UPDATE parts SET stock = ROUND(stock + ?, 2) WHERE id = ?")
    .run(sign * Number(item.qty || 0), item.ref_id);

  return partStock(item.ref_id);
}

export function partStock(partId: number): PartStock | null {
  return (
    (sqlite
      .prepare("SELECT id, name, stock, min_qty, supplier, ordered_at FROM parts WHERE id = ?")
      .get(partId) as PartStock | undefined) || null
  );
}

/** Запчасти, которых осталось мало (остаток ниже минимума). */
export function lowStock(): PartStock[] {
  return sqlite
    .prepare(
      `SELECT id, name, stock, min_qty, supplier, ordered_at FROM parts
       WHERE active = 1 AND min_qty > 0 AND stock <= min_qty
       ORDER BY (stock - min_qty), name LIMIT 20`
    )
    .all() as PartStock[];
}

export function markOrdered(partId: number): boolean {
  const r = sqlite
    .prepare("UPDATE parts SET ordered_at = datetime('now','localtime') WHERE id = ?")
    .run(partId);
  return r.changes > 0;
}

export function stockText(part: PartStock): string {
  return `${part.name}: остаток ${part.stock}, минимум ${part.min_qty}${part.supplier ? `, поставщик ${part.supplier}` : ""}`;
}
