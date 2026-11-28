-- Платежи: касса, частичные оплаты, способы оплаты.
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER,
  client_id INTEGER,
  amount REAL NOT NULL DEFAULT 0,
  method TEXT NOT NULL DEFAULT 'cash',
  note TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_payments_created ON payments(created_at);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);

-- Утверждение начислений мастеру и статус выплаты по месяцам.
ALTER TABLE order_items ADD COLUMN approved INTEGER NOT NULL DEFAULT 0;
ALTER TABLE order_items ADD COLUMN approved_at TEXT;
ALTER TABLE order_items ADD COLUMN approved_by INTEGER;

CREATE TABLE IF NOT EXISTS payrolls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  master_id INTEGER NOT NULL,
  period TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  amount REAL NOT NULL DEFAULT 0,
  works INTEGER NOT NULL DEFAULT 0,
  approved_at TEXT,
  paid_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE(master_id, period)
);

-- Склад: минимальный остаток, поставщик, отметка заказа.
ALTER TABLE parts ADD COLUMN min_qty REAL NOT NULL DEFAULT 0;
ALTER TABLE parts ADD COLUMN supplier TEXT;
ALTER TABLE parts ADD COLUMN ordered_at TEXT;

-- Подтверждение записи клиентом за 2 часа.
ALTER TABLE bookings ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0;

-- Ожидание поставки запчастей: дата, которую видит клиент.
ALTER TABLE orders ADD COLUMN parts_eta TEXT;

-- Лист ожидания на запись, когда свободных окон нет.
CREATE TABLE IF NOT EXISTS booking_waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER,
  name TEXT,
  phone TEXT,
  service_id INTEGER,
  master_id INTEGER,
  date_from TEXT,
  status TEXT NOT NULL DEFAULT 'waiting',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- Подтверждение привязки: код сначала запоминается, профиль привязывается только после «Да».
CREATE TABLE IF NOT EXISTS staff_link_pending (
  max_user_id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- Ограничение попыток ввода кода привязки мастера.
CREATE TABLE IF NOT EXISTS staff_link_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  max_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_staff_attempts ON staff_link_attempts(max_user_id, created_at);

-- Новые настройки: несколько админов, ссылка на отзывы, бэкапы, дайджесты.
INSERT OR IGNORE INTO settings (key, value) VALUES ('bot_admin_max_ids', '');
INSERT OR IGNORE INTO settings (key, value) VALUES ('review_url', '');
INSERT OR IGNORE INTO settings (key, value) VALUES ('backup_keep_days', '30');
INSERT OR IGNORE INTO settings (key, value) VALUES ('digest_morning', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('digest_weekly', '1');

-- COALESCE: на чистой базе старого ключа bot_admin_max_id нет, подзапрос даёт NULL,
-- а settings.value объявлен NOT NULL — без COALESCE миграция падала на новой базе.
UPDATE settings SET value = COALESCE((SELECT value FROM settings WHERE key = 'bot_admin_max_id'), '')
WHERE key = 'bot_admin_max_ids' AND value = '';
