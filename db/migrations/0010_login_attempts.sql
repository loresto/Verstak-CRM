-- Попытки входа: защита от перебора пароля. Приложение работает в локальной сети,
-- поэтому после серии неудач логин на время блокируется (см. lib/login-guard.ts).
CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_created ON login_attempts(created_at);
