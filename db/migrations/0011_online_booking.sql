-- Онлайн-запись с публичной страницы: журнал заявок для антиспама
-- (не больше нескольких заявок с одного IP в час) и токены клиентского кабинета.
CREATE TABLE IF NOT EXISTS booking_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_booking_requests_time ON booking_requests(created_at, ip);

CREATE TABLE IF NOT EXISTS client_tokens (
  token TEXT PRIMARY KEY,
  client_id INTEGER NOT NULL UNIQUE REFERENCES clients(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- Календарь и подбор слотов фильтруют записи по дате.
CREATE INDEX IF NOT EXISTS idx_bookings_start ON bookings(start_at);
