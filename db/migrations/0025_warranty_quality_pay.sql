-- Гарантия, контроль качества, оплата по ссылке и схема повреждений.
-- Гарантийный случай — новый наряд со ссылкой на исходный (warranty_of),
-- позиции по гарантии помечаются warranty=1 и не входят в сумму к оплате.

ALTER TABLE orders ADD COLUMN warranty_of INTEGER REFERENCES orders(id) ON DELETE SET NULL;
ALTER TABLE order_items ADD COLUMN warranty INTEGER NOT NULL DEFAULT 0;

-- Публичная ссылка на оплату наряда: /pay/<token>. Токен — как пароль,
-- создаётся по кнопке, в логи не пишется.
ALTER TABLE orders ADD COLUMN pay_token TEXT;
ALTER TABLE orders ADD COLUMN pay_claimed_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_pay_token ON orders(pay_token);

-- Чек-лист контроля качества перед выдачей: строки появляются при отметке.
CREATE TABLE IF NOT EXISTS order_checklist (
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item TEXT NOT NULL,
  done_at TEXT NOT NULL,
  done_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (order_id, item)
);

-- Повреждения на схеме автомобиля при приёмке. x/y — проценты от схемы,
-- чтобы отметки совпадали на телефоне и на компьютере.
CREATE TABLE IF NOT EXISTS order_damages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  x REAL NOT NULL,
  y REAL NOT NULL,
  kind TEXT NOT NULL DEFAULT 'scratch',
  note TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_order_damages_order ON order_damages(order_id);
