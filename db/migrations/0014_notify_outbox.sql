-- Очередь исходящих уведомлений MAX: одно сообщение — одна строка.
-- Нужна, чтобы отправка не терялась при сетевом сбое и не дублировалась
-- при повторном запуске события (дедупликация по dedupe_key).
CREATE TABLE IF NOT EXISTS notify_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  user_id TEXT,
  chat_id TEXT,
  text TEXT NOT NULL,
  buttons TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notify_outbox_pending ON notify_outbox(status, next_at);
CREATE INDEX IF NOT EXISTS idx_notify_outbox_sent ON notify_outbox(sent_at);
