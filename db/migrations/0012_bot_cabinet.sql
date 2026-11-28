-- Кабинет клиента в MAX: состояния диалога (выбор записи, подтверждение
-- отмены, выбор нового окна при переносе). Хранятся недолго — 30 минут.
CREATE TABLE IF NOT EXISTS bot_state (
  max_user_id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  booking_id INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- Ближайшие записи клиента: выборка по клиенту и дате.
CREATE INDEX IF NOT EXISTS idx_bookings_client_start ON bookings(client_id, start_at);