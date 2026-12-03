/**
 * Склад: журнал движений и остаток.
 *
 * Каждое изменение parts.stock пишет строку в stock_moves: приход от поставщика,
 * списание по наряду, возврат, инвентаризация или ручная правка. Остаток —
 * текущее сальдо, журнал объясняет расхождение.
 */
import { sqlite } from "@/lib/db";

export type PartStock = {
  id: number;
  name: string;
  stock: number;
  min_qty: number;
  supplier: string | null;
  ordered_at: string | null;
};

export type StockMoveKind = "in" | "out" | "return" | "inventory" | "adjust";

export type StockMove = {
  id: number;
  kind: StockMoveKind;
  qty: number;
  stock_after: number;
  cost: number | null;
  supplier: string | null;
  note: string | null;
  order_id: number | null;
  order_number: string | null;
  user_name: string | null;
  created_at: string;
};

export const STOCK_MOVE_LABELS: Record<StockMoveKind, string> = {
  in: "Приход",
  out: "Списание",
  return: "Возврат",
  inventory: "Инвентаризация",
  adjust: "Правка",
};

type MoveOpts = {
  kind: StockMoveKind;
  orderId?: number | null;
  itemId?: number | null;
  cost?: number | null;
  supplier?: string | null;
  note?: string | null;
  userId?: number | null;
};

/** Меняет остаток на delta и пишет движение. */
export function changeStock(partId: number, delta: number, opts: MoveOpts): PartStock | null {
  const amount = Math.round(Number(delta) * 100) / 100;
  if (!Number.isFinite(amount) || amount === 0) return partStock(partId);
  const part = partStock(partId);
  if (!part) return null;
  const after = Math.round((Number(part.stock) + amount) * 100) / 100;
  sqlite.prepare("UPDATE parts SET stock = ? WHERE id = ?").run(after, partId);
  sqlite
    .prepare(
      `INSERT INTO stock_moves (part_id, order_id, item_id, kind, qty, stock_after, cost, supplier, note, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      partId,
      opts.orderId ?? null,
      opts.itemId ?? null,
      opts.kind,
      amount,
      after,
      opts.cost ?? null,
      opts.supplier ?? null,
      opts.note ?? null,
      opts.userId ?? null
    );
  return { ...part, stock: after };
}

/** Изменяет остаток по позиции наряда (kind='part' с привязкой к складу). */
export function adjustStockForItem(itemId: number, sign: 1 | -1, userId?: number | null): PartStock | null {
  const item = sqlite
    .prepare("SELECT kind, ref_id, qty, order_id FROM order_items WHERE id = ?")
    .get(itemId) as
    | { kind: string; ref_id: number | null; qty: number; order_id: number }
    | undefined;
  if (!item || item.kind !== "part" || !item.ref_id) return null;

  return changeStock(item.ref_id, sign * Number(item.qty || 0), {
    kind: sign < 0 ? "out" : "return",
    orderId: item.order_id,
    itemId,
    userId,
  });
}

/** Правка количества уже отмеченной запчасти: доводим склад до нового количества. */
export function syncItemStock(itemId: number, delta: number, userId?: number | null): PartStock | null {
  const item = sqlite
    .prepare("SELECT kind, ref_id, qty, done, order_id FROM order_items WHERE id = ?")
    .get(itemId) as
    | { kind: string; ref_id: number | null; qty: number; done: number; order_id: number }
    | undefined;
  if (!item || item.kind !== "part" || !item.ref_id || !item.done) return null;
  return changeStock(item.ref_id, delta, {
    kind: delta < 0 ? "out" : "return",
    orderId: item.order_id,
    itemId,
    note: "Изменение количества в наряде",
    userId,
  });
}

/** Принять поставку: количество, закупочная цена, поставщик. */
export function receivePart(
  partId: number,
  qty: number,
  opts: { cost?: number | null; supplier?: string | null; note?: string | null; userId?: number | null } = {}
): PartStock | null {
  const amount = Math.round(Number(qty) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const patch: Record<string, number | string | null> = { ordered_at: null };
  if (opts.cost != null && Number(opts.cost) > 0) patch.cost = Number(opts.cost);
  if (opts.supplier) patch.supplier = opts.supplier;
  const sets = Object.keys(patch).map((k) => `${k} = ?`).join(", ");
  sqlite.prepare(`UPDATE parts SET ${sets} WHERE id = ?`).run(...Object.values(patch), partId);
  return changeStock(partId, amount, {
    kind: "in",
    cost: opts.cost ?? null,
    supplier: opts.supplier ?? null,
    note: opts.note ?? null,
    userId: opts.userId ?? null,
  });
}

/** Инвентаризация: ставим фактический остаток, разница остаётся в журнале. */
export function inventoryPart(
  partId: number,
  fact: number,
  opts: { note?: string | null; userId?: number | null } = {}
): PartStock | null {
  const part = partStock(partId);
  if (!part) return null;
  const next = Math.max(0, Math.round(Number(fact) * 100) / 100);
  const delta = Math.round((next - Number(part.stock)) * 100) / 100;
  if (delta === 0) return part;
  return changeStock(partId, delta, {
    kind: "inventory",
    note: opts.note || `Фактически ${next}, было ${part.stock}`,
    userId: opts.userId ?? null,
  });
}

/** Ручная правка остатка в карточке запчасти — тоже движение. */
export function setPartStock(partId: number, next: number, userId?: number | null): PartStock | null {
  const part = partStock(partId);
  if (!part) return null;
  const delta = Math.round((Number(next) - Number(part.stock)) * 100) / 100;
  if (delta === 0) return part;
  return changeStock(partId, delta, { kind: "adjust", userId: userId ?? null });
}

export function partStock(partId: number): PartStock | null {
  return (
    (sqlite
      .prepare("SELECT id, name, stock, min_qty, supplier, ordered_at FROM parts WHERE id = ?")
      .get(partId) as PartStock | undefined) || null
  );
}

export function stockMoves(partId: number, limit = 12): StockMove[] {
  return sqlite
    .prepare(
      `SELECT m.id, m.kind, m.qty, m.stock_after, m.cost, m.supplier, m.note,
              m.order_id, o.number AS order_number, u.name AS user_name, m.created_at
       FROM stock_moves m
       LEFT JOIN orders o ON o.id = m.order_id
       LEFT JOIN users u ON u.id = m.created_by
       WHERE m.part_id = ?
       ORDER BY m.id DESC LIMIT ?`
    )
    .all(partId, Math.min(100, Math.max(1, limit))) as StockMove[];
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
