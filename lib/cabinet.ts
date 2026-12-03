// Директивы server-only здесь нет: токены читает и MAX-бот (процесс вне Next),
// как и в lib/reminders.ts. Сам модуль всё равно серверный — sqlite и node:crypto.
import crypto from "node:crypto";
import { sqlite } from "@/lib/db";

export type CabinetClient = {
  id: number;
  name: string;
  phone: string;
  discount_pct: number;
};

export type CabinetCar = {
  id: number;
  plate: string;
  make: string | null;
  model: string | null;
  year: number | null;
  mileage: number | null;
};

export type CabinetBooking = {
  id: number;
  start_at: string;
  duration: number;
  status: string;
  service: string | null;
  master: string | null;
};

export type CabinetOrder = {
  id: number;
  number: string;
  status: string;
  created_at: string;
  closed_at: string | null;
  plate: string | null;
  total: number;
  paid: number;
};

export type CabinetDoc = {
  id: number;
  order_id: number | null;
  kind: string;
  number: string;
  total: number;
  created_at: string;
};

export type Cabinet = {
  client: CabinetClient;
  cars: CabinetCar[];
  bookings: CabinetBooking[];
  orders: CabinetOrder[];
  docs: CabinetDoc[];
  debt: number;
  paidTotal: number;
};

const TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;

/** Личный токен клиента: создаём один раз и храним в БД (можно отозвать). */
export function ensureClientToken(clientId: number): string {
  const existing = sqlite
    .prepare("SELECT token FROM client_tokens WHERE client_id = ?")
    .get(clientId) as { token: string } | undefined;
  if (existing) return existing.token;

  for (let i = 0; i < 5; i++) {
    const token = crypto.randomBytes(24).toString("base64url");
    try {
      sqlite
        .prepare("INSERT INTO client_tokens (token, client_id) VALUES (?, ?)")
        .run(token, clientId);
      return token;
    } catch {
      // коллизия токена — почти невозможно, пробуем ещё раз
    }
  }
  throw new Error("Не удалось создать токен кабинета");
}

export function cabinetTokenFor(clientId: number): string | null {
  const row = sqlite
    .prepare("SELECT token FROM client_tokens WHERE client_id = ?")
    .get(clientId) as { token: string } | undefined;
  return row?.token ?? null;
}

/** Данные кабинета по токену; null — токен неизвестен или отозван. */
export function cabinetByToken(token: string): Cabinet | null {
  if (!TOKEN_RE.test(token)) return null;
  const link = sqlite
    .prepare("SELECT client_id FROM client_tokens WHERE token = ?")
    .get(token) as { client_id: number } | undefined;
  if (!link) return null;

  const client = sqlite
    .prepare("SELECT id, name, phone, discount_pct FROM clients WHERE id = ?")
    .get(link.client_id) as CabinetClient | undefined;
  if (!client) return null;

  const cars = sqlite
    .prepare(
      "SELECT id, plate, make, model, year, mileage FROM vehicles WHERE client_id = ? ORDER BY plate"
    )
    .all(client.id) as CabinetCar[];

  const bookings = sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.duration, b.status, s.name AS service, u.name AS master
       FROM bookings b
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN users u ON u.id = b.master_id
       WHERE b.client_id = ?
       ORDER BY b.start_at DESC LIMIT 12`
    )
    .all(client.id) as CabinetBooking[];

  const orders = sqlite
    .prepare(
      `SELECT o.id, o.number, o.status, o.created_at, o.closed_at, v.plate,
              od.total, o.paid
       FROM orders o
       JOIN order_due od ON od.order_id = o.id
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       WHERE o.client_id = ? ORDER BY o.id DESC LIMIT 20`
    )
    .all(client.id) as CabinetOrder[];

  const docs = sqlite
    .prepare(
      `SELECT d.id, d.order_id, d.kind, d.number, d.total, d.created_at
       FROM documents d JOIN orders o ON o.id = d.order_id
       WHERE o.client_id = ? ORDER BY d.id DESC LIMIT 20`
    )
    .all(client.id) as CabinetDoc[];

  // Долг и оплачено считаются по всем нарядам, без лимита списка и без отменённых.
  const totals = sqlite
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN o.status <> 'canceled' THEN od.total ELSE 0 END),0) billed,
              COALESCE(SUM(CASE WHEN o.status <> 'canceled' THEN o.paid ELSE 0 END),0) paid
       FROM orders o JOIN order_due od ON od.order_id = o.id
       WHERE o.client_id = ?`
    )
    .get(client.id) as { billed: number; paid: number };
  const debt = Math.max(0, Number(totals.billed || 0) - Number(totals.paid || 0));
  const paidTotal = Number(totals.paid || 0);

  return { client, cars, bookings, orders, docs, debt, paidTotal };
}

/**
 * Документ доступен только через кабинет своего клиента:
 * проверяем, что наряд документа принадлежит владельцу токена.
 */
export function documentByToken(token: string, docId: number) {
  if (!TOKEN_RE.test(token) || !Number.isFinite(docId)) return null;
  const row = sqlite
    .prepare(
      `SELECT d.id, d.kind, d.number, d.payload, d.created_at
       FROM documents d
       JOIN orders o ON o.id = d.order_id
       JOIN client_tokens t ON t.client_id = o.client_id
       WHERE t.token = ? AND d.id = ?`
    )
    .get(token, docId) as
    | { id: number; kind: string; number: string; payload: string; created_at: string }
    | undefined;
  return row ?? null;
}
