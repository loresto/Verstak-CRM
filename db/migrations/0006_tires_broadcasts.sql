-- Подкатегории услуг: «Шиномонтаж» → «Легковые автомобили R15–R16», «Дополнительные услуги» и т.д.
ALTER TABLE services ADD COLUMN subcategory TEXT NOT NULL DEFAULT '';

-- Две позиции из старой категории «Шины» тоже относятся к шиномонтажу.
UPDATE services
SET category = 'Шиномонтаж', subcategory = 'Комплекты', name = trim(replace(name, 'Шиномонтаж, ', ''))
WHERE category = 'Шины' AND name LIKE 'Шиномонтаж, %';

UPDATE services
SET category = 'Шиномонтаж', subcategory = 'Дополнительные услуги'
WHERE category = 'Шины';

-- Легаси-категории вида «Шиномонтаж · Легковые автомобили» → категория + подкатегория.
-- Названия работ не трогаем: раздел хранится в отдельном поле.
UPDATE services
SET category = 'Шиномонтаж', subcategory = trim(replace(category, 'Шиномонтаж · ', ''))
WHERE category LIKE 'Шиномонтаж · %';

-- История рассылок клиентам
CREATE TABLE IF NOT EXISTS broadcasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  template TEXT,
  text TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  sent INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS broadcast_recipients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  broadcast_id INTEGER NOT NULL REFERENCES broadcasts(id) ON DELETE CASCADE,
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  max_user_id TEXT,
  status TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_broadcast ON broadcast_recipients(broadcast_id);
