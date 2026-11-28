-- Обратная связь по сигналам агента: 👍 поднимает сигнал, 👎 опускает, два 👎 скрывают.
CREATE TABLE IF NOT EXISTS insight_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  insight_id TEXT NOT NULL,
  direction TEXT NOT NULL,
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_insight_feedback ON insight_feedback(insight_id, created_at);

-- Цель по выручке на месяц, ₽. 0 — цель не задана.
INSERT OR IGNORE INTO settings (key, value) VALUES ('revenue_goal_month', '0');
