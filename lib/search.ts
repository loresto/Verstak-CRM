import { sqlite } from "@/lib/db";

export type SearchHit = {
  type: "client" | "order" | "service";
  id: number;
  title: string;
  subtitle: string;
  href: string;
};

/**
 * Быстрый поиск по всей CRM: клиенты (имя, телефон, теги, госномер, VIN),
 * наряды (номер, клиент, телефон, авто) и каталог работ.
 */
export function globalSearch(raw: string): SearchHit[] {
  const q = raw.trim();
  if (q.length < 2) return [];
  const like = `%${q}%`;
  const hits: SearchHit[] = [];

  const clients = sqlite
    .prepare(
      `SELECT c.id, c.name, c.phone, c.tags,
              (SELECT group_concat(v.plate, ' · ') FROM vehicles v WHERE v.client_id = c.id) AS cars
         FROM clients c
        WHERE c.name LIKE ? OR c.phone LIKE ? OR c.tags LIKE ?
           OR EXISTS (SELECT 1 FROM vehicles v WHERE v.client_id = c.id
                       AND (v.plate LIKE ? OR v.vin LIKE ?))
        ORDER BY c.name LIMIT 5`
    )
    .all(like, like, like, like, like) as
    { id: number; name: string; phone: string; tags: string | null; cars: string | null }[];

  for (const c of clients) {
    hits.push({
      type: "client",
      id: c.id,
      title: c.name,
      subtitle: [c.phone, c.cars, c.tags].filter(Boolean).join(" · "),
      href: `/clients/${c.id}`,
    });
  }

  const orders = sqlite
    .prepare(
      `SELECT o.id, o.number, o.status, c.name AS client_name, v.plate
         FROM orders o
         LEFT JOIN clients c ON c.id = o.client_id
         LEFT JOIN vehicles v ON v.id = o.vehicle_id
        WHERE o.number LIKE ? OR c.name LIKE ? OR c.phone LIKE ?
           OR v.plate LIKE ? OR v.vin LIKE ?
        ORDER BY o.id DESC LIMIT 5`
    )
    .all(like, like, like, like, like) as
    { id: number; number: string; status: string; client_name: string | null; plate: string | null }[];

  for (const o of orders) {
    hits.push({
      type: "order",
      id: o.id,
      title: `Наряд № ${o.number}`,
      subtitle: [o.client_name, o.plate].filter(Boolean).join(" · "),
      href: `/orders/${o.id}`,
    });
  }

  const services = sqlite
    .prepare(
      `SELECT id, name, category, price FROM services
        WHERE active = 1 AND name LIKE ? ORDER BY name LIMIT 4`
    )
    .all(like) as { id: number; name: string; category: string; price: number }[];

  for (const s of services) {
    hits.push({
      type: "service",
      id: s.id,
      title: s.name,
      subtitle: `${s.category} · ${s.price.toLocaleString("ru-RU")} ₽`,
      href: `/catalog?q=${encodeURIComponent(s.name)}`,
    });
  }

  return hits;
}
