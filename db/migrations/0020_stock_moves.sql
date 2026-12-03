-- Движения склада: приход, списание по наряду, возврат, инвентаризация.
-- Остаток в parts.stock остаётся текущим сальдо, а stock_moves — журнал,
-- по которому видно, откуда взялось расхождение.
CREATE TABLE IF NOT EXISTS stock_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  part_id INTEGER NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
  order_id INTEGER,
  item_id INTEGER,
  kind TEXT NOT NULL,
  qty REAL NOT NULL,
  stock_after REAL NOT NULL,
  cost REAL,
  supplier TEXT,
  note TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_stock_moves_part ON stock_moves(part_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_stock_moves_order ON stock_moves(order_id, id DESC);
