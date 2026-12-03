-- Единая формула долга по наряду: сумма позиций минус скидка минус оплачено.
-- Экраны берут её из вьюхи, а не повторяют формулу каждый по-своему.
DROP VIEW IF EXISTS order_due;
CREATE VIEW order_due AS
SELECT
  o.id AS order_id,
  ROUND(COALESCE(i.total, 0) - o.discount, 2) AS total,
  ROUND(o.paid, 2) AS paid,
  ROUND(COALESCE(i.total, 0) - o.discount - o.paid, 2) AS due
FROM orders o
LEFT JOIN (
  SELECT order_id, SUM(qty * price) AS total FROM order_items GROUP BY order_id
) i ON i.order_id = o.id;
