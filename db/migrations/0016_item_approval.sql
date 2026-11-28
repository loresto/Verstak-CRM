-- Дефектная ведомость: решение клиента по каждой работе.
-- pending — ещё не согласовано, approved — согласовано, declined — отказ.
ALTER TABLE order_items ADD COLUMN approval TEXT NOT NULL DEFAULT 'pending';
