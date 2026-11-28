-- Скидка в процентах: форма наряда умеет режим «%», сумма в ₽ по-прежнему
-- хранится в orders.discount (её используют все итоги и документы).
ALTER TABLE orders ADD COLUMN discount_pct REAL NOT NULL DEFAULT 0;