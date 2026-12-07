-- Отсутствия мастеров: отпуск, больничный, выходной — чтобы запись не ставилась
-- на человека, которого в этот день нет.
CREATE TABLE IF NOT EXISTS staff_absences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'vacation',
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_absences_dates ON staff_absences(user_id, date_from, date_to);
