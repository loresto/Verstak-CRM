-- Избранные клиенты: постоянники и VIP, которых держим наверху списка.
ALTER TABLE clients ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_clients_favorite ON clients(favorite, name);
