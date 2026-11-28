-- Чек-лист приёмки автомобиля: JSON со списком отметок и комментарием.
ALTER TABLE orders ADD COLUMN acceptance TEXT;

-- Фото до/после ремонта. Файлы лежат в data/uploads/orders/<id>/.
CREATE TABLE IF NOT EXISTS order_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'before',
  file TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT 'image/jpeg',
  note TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_order_photos_order ON order_photos(order_id);

-- Журнал автоматических сообщений: по одной записи на событие.
CREATE TABLE IF NOT EXISTS notification_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE (kind, entity_id)
);

-- Оценки клиентов после выдачи: score заполняется ответом в MAX.
CREATE TABLE IF NOT EXISTS ratings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  max_user_id TEXT,
  score INTEGER,
  comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  answered_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ratings_client ON ratings(client_id, created_at);

-- Напоминания о плановом ТО по пробегу/дате.
CREATE TABLE IF NOT EXISTS maintenance_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'to',
  status TEXT NOT NULL DEFAULT 'sent',
  sent_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_maintenance_vehicle ON maintenance_log(vehicle_id, sent_at);
