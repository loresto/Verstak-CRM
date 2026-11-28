-- Панель MAX-бота: одно сообщение на диалог, которое обновляется на месте.
CREATE TABLE IF NOT EXISTS bot_panel (
  max_user_id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  message_id TEXT,
  mode TEXT NOT NULL DEFAULT 'client',
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- id отправленного сообщения: по нему панель удаляется, если правка не удалась.
ALTER TABLE bot_messages ADD COLUMN message_id TEXT;

-- MAX-аккаунт сотрудника: по нему бот узнаёт мастера.
ALTER TABLE users ADD COLUMN max_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_max_id
  ON users(max_id) WHERE max_id IS NOT NULL AND max_id <> '';

-- Одноразовые коды привязки сотрудника к MAX (выдаются на сайте).
CREATE TABLE IF NOT EXISTS staff_link_codes (
  code TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  expires_at TEXT NOT NULL
);
