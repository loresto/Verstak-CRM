-- Отметка захвата сообщения: веб-процесс и воркер бота могут отправлять
-- очередь одновременно, сообщение должен забрать только один из них.
ALTER TABLE notify_outbox ADD COLUMN claimed_at TEXT;
CREATE INDEX IF NOT EXISTS idx_notify_outbox_claimed ON notify_outbox(status, claimed_at);
