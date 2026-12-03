-- Внутренние заметки смены: передать ключи, проверить заказ, напомнить мастеру.
-- Видны всем сотрудникам; автор и админ могут удалить, закрепить может любой.
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_notes_pinned ON notes(pinned DESC, id DESC);
