-- Теги клиентов: «такси», «корпоративный», «только ТО» — для сегментов и фильтра.
ALTER TABLE clients ADD COLUMN tags TEXT;

-- Сохранённые выборки: имя + ссылка с фильтрами, общие для смены.
CREATE TABLE IF NOT EXISTS saved_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  href TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_saved_views_created ON saved_views(created_at DESC);
