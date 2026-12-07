"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db, clients, vehicles, sqlite } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { digits, plate } from "@/lib/utils";
import { ensureClientToken } from "@/lib/cabinet";
import { generateTestData } from "@/lib/test-data";

export type Result = { ok: boolean; error?: string; id?: number; /** Сохранено, но с замечанием */ warning?: string };

const phoneOf = (v: string) => digits(v).slice(-10);

const clientSchema = z.object({
  name: z.string().trim().min(2, "Укажите имя или название организации").max(160),
  phone: z.string().trim().min(10, "Укажите телефон"),
  email: z.string().trim().email("Некорректный e-mail").optional().or(z.literal("")),
  note: z.string().trim().max(1000).optional().or(z.literal("")),
  kind: z.enum(["person", "company"]).default("person"),
  inn: z.string().trim().max(12).optional().or(z.literal("")),
  kpp: z.string().trim().max(9).optional().or(z.literal("")),
  ogrn: z.string().trim().max(15).optional().or(z.literal("")),
  legal_address: z.string().trim().max(300).optional().or(z.literal("")),
  contact_name: z.string().trim().max(120).optional().or(z.literal("")),
  discount_pct: z.coerce.number().min(0).max(100).optional().or(z.literal(0)),
  tags: z.string().trim().max(200).optional().or(z.literal("")),
});

/** Теги приводим к виду «такси, корпоративный»: без дублей и пустых кусков. */
function normalizeTags(raw: unknown): string | null {
  const parts = String(raw || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const unique = [...new Set(parts)].slice(0, 10);
  return unique.length ? unique.join(", ") : null;
}

function orgFields(v: z.infer<typeof clientSchema>) {
  const inn = digits(v.inn);
  const kpp = digits(v.kpp);
  const ogrn = digits(v.ogrn);
  const check = (value: string, len: number[], label: string) =>
    value && !len.includes(value.length) ? `${label}: ${len.join(" или ")} цифр` : null;
  return (
    check(inn, [10, 12], "ИНН") ||
    check(kpp, [9], "КПП") ||
    check(ogrn, [13, 15], "ОГРН") ||
    null
  );
}

function orgValues(v: z.infer<typeof clientSchema>) {
  return {
    kind: v.kind,
    legalAddress: v.legal_address || null,
    inn: digits(v.inn) || null,
    kpp: digits(v.kpp) || null,
    ogrn: digits(v.ogrn) || null,
    contactName: v.contact_name || null,
  };
}

function fail(error: string): Result {
  return { ok: false, error };
}

/**
 * Импорт клиентов из CSV (Excel): Имя;Телефон;Email;Заметка.
 * Совпадение по телефону — обновляем имя/почту/заметку, иначе создаём.
 */
export async function importClientsCsv(formData: FormData): Promise<Result & { created?: number; updated?: number }> {
  const me = await requireUser();
  if (me.role !== "admin") return { ok: false, error: "Импорт делает администратор" };
  const file = formData.get("file");
  const raw = file instanceof File ? await file.text() : String(formData.get("csv") || "");
  const text = raw.replace(/^\uFEFF/, "").trim();
  if (!text) return { ok: false, error: "Файл пустой" };

  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length > 5000) return fail("Файл больше 5000 строк — разбейте его на части");
  let created = 0;
  let updated = 0;
  let skipped = 0;

  // Импорт одной транзакцией: ошибка в середине не оставляет половину базы.
  const run = sqlite.transaction(() => {
  for (const line of lines) {
    const cells = line.split(/[;\t]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    if (/^(имя|name)$/i.test(cells[0] || "")) continue;
    const name = cells[0] || "";
    const phone = digits(cells[1] || "").slice(-10);
    if (!name || phone.length !== 10) {
      skipped += 1;
      continue;
    }
    const email = cells[2] || null;
    const note = cells[3] || null;
    const exists = sqlite.prepare("SELECT id FROM clients WHERE phone = ?").get(phone) as { id: number } | undefined;
    if (exists) {
      sqlite
        .prepare("UPDATE clients SET name = ?, email = COALESCE(?, email), note = COALESCE(?, note) WHERE id = ?")
        .run(name, email, note, exists.id);
      updated += 1;
    } else {
      sqlite
        .prepare("INSERT INTO clients (name, phone, email, note) VALUES (?,?,?,?)")
        .run(name, phone, email, note);
      created += 1;
    }
  }
  });
  try {
    run();
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Импорт не удался — изменения отменены");
  }

  logAction(me.id, "clients.import", "client", undefined, { created, updated, skipped });
  revalidatePath("/clients");
  if (!created && !updated) return { ok: false, error: "Не нашли ни одной строки с именем и телефоном" };
  return { ok: true, created, updated };
}

export async function createClient(formData: FormData): Promise<Result> {
  const user = await requireUser();
  const parsed = clientSchema.safeParse({
    name: formData.get("name"),
    phone: formData.get("phone"),
    email: formData.get("email") || "",
    note: formData.get("note") || "",
    kind: formData.get("kind") || "person",
    inn: formData.get("inn") || "",
    kpp: formData.get("kpp") || "",
    ogrn: formData.get("ogrn") || "",
    legal_address: formData.get("legal_address") || "",
    contact_name: formData.get("contact_name") || "",
    discount_pct: formData.get("discount_pct") || 0,
    tags: formData.get("tags") || "",
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || "Проверьте поля");
  const orgError = orgFields(parsed.data);
  if (orgError) return fail(orgError);

  const phone = phoneOf(parsed.data.phone);
  if (phone.length !== 10) return fail("Телефон должен содержать 10 цифр");

  const exists = db.select({ id: clients.id }).from(clients).where(eq(clients.phone, phone)).get();
  if (exists) return fail("Клиент с таким телефоном уже есть");

  const created = db
    .insert(clients)
    .values({
      name: parsed.data.name,
      phone,
      email: parsed.data.email || null,
      note: parsed.data.note || null,
      discountPct: Number(parsed.data.discount_pct) || 0,
      tags: normalizeTags(parsed.data.tags),
      ...orgValues(parsed.data),
    })
    .returning({ id: clients.id })
    .get();

  const carPlate = plate(String(formData.get("car_plate") || ""));
  let warning: string | undefined;
  if (carPlate) {
    const busy = db.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.plate, carPlate)).get();
    if (busy) {
      warning = `Клиент создан, но номер ${carPlate} уже закреплён за другим клиентом — автомобиль не добавлен. Откройте карточку и привяжите другой номер.`;
    } else {
      db.insert(vehicles)
        .values({
          clientId: created.id,
          plate: carPlate,
          make: String(formData.get("car_make") || "").trim() || null,
          model: String(formData.get("car_model") || "").trim() || null,
          year: Number(formData.get("car_year")) || null,
        })
        .run();
    }
  }

  logAction(user.id, "client.create", "client", created.id, { name: parsed.data.name, warning });
  revalidatePath("/clients");
  return { ok: true, id: created.id, warning };
}

export async function updateClient(id: number, formData: FormData): Promise<Result> {
  const user = await requireUser();
  const parsed = clientSchema.safeParse({
    name: formData.get("name"),
    phone: formData.get("phone"),
    email: formData.get("email") || "",
    note: formData.get("note") || "",
    kind: formData.get("kind") || "person",
    inn: formData.get("inn") || "",
    kpp: formData.get("kpp") || "",
    ogrn: formData.get("ogrn") || "",
    legal_address: formData.get("legal_address") || "",
    contact_name: formData.get("contact_name") || "",
    discount_pct: formData.get("discount_pct") || 0,
    tags: formData.get("tags") || "",
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || "Проверьте поля");
  const orgError = orgFields(parsed.data);
  if (orgError) return fail(orgError);

  const phone = phoneOf(parsed.data.phone);
  if (phone.length !== 10) return fail("Телефон должен содержать 10 цифр");
  const busy = db.select({ id: clients.id }).from(clients).where(eq(clients.phone, phone)).get();
  if (busy && busy.id !== id) return fail("Телефон занят другим клиентом");

  db.update(clients)
    .set({
      name: parsed.data.name,
      phone,
      email: parsed.data.email || null,
      note: parsed.data.note || null,
      discountPct: Number(parsed.data.discount_pct) || 0,
      tags: normalizeTags(parsed.data.tags),
      ...orgValues(parsed.data),
    })
    .where(eq(clients.id, id))
    .run();

  logAction(user.id, "client.update", "client", id);
  revalidatePath("/clients");
  revalidatePath(`/clients/${id}`);
  return { ok: true, id };
}

/** Добавить/убрать клиента из избранного (постоянники и VIP). */
export async function toggleClientFavorite(id: number): Promise<Result> {
  const user = await requireUser();
  const row = db.select({ favorite: clients.favorite }).from(clients).where(eq(clients.id, id)).get();
  if (!row) return fail("Клиент не найден");
  const favorite = row.favorite ? 0 : 1;
  db.update(clients).set({ favorite }).where(eq(clients.id, id)).run();
  logAction(user.id, "client.favorite", "client", id, { favorite });
  revalidatePath("/clients");
  revalidatePath(`/clients/${id}`);
  return { ok: true, id };
}

/**
 * Удаление пачкой из списка клиентов.
 * Автомобили уходят вместе с клиентом (CASCADE), история нарядов остаётся —
 * в наряде client_id становится NULL, документы и суммы не меняются.
 */
export async function deleteClients(ids: number[]): Promise<Result & { deleted?: number }> {
  const user = await requireUser();
  if (user.role !== "admin") return fail("Удалять клиентов может только администратор");
  const list = [
    ...new Set(
      (Array.isArray(ids) ? ids : [])
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    ),
  ].slice(0, 500);
  if (list.length === 0) return fail("Никто не выбран");

  const deleted = sqlite.transaction(() => {
    const del = sqlite.prepare("DELETE FROM clients WHERE id = ?");
    return list.reduce((sum, id) => sum + del.run(id).changes, 0);
  })();

  logAction(user.id, "client.delete_many", "client", undefined, { ids: list, deleted });
  revalidatePath("/clients");
  return { ok: true, deleted };
}

export async function deleteClient(id: number): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return fail("Удалять клиентов может только администратор");
  db.delete(clients).where(eq(clients.id, id)).run();
  logAction(user.id, "client.delete", "client", id);
  revalidatePath("/clients");
  return { ok: true };
}

const carSchema = z.object({
  plate: z.string().trim().min(3, "Укажите госномер"),
  make: z.string().trim().max(60).optional().or(z.literal("")),
  model: z.string().trim().max(60).optional().or(z.literal("")),
  year: z.string().optional().or(z.literal("")),
  vin: z.string().trim().max(40).optional().or(z.literal("")),
  mileage: z.string().optional().or(z.literal("")),
  note: z.string().trim().max(500).optional().or(z.literal("")),
});

export async function saveVehicle(clientId: number, vehicleId: number | null, formData: FormData): Promise<Result> {
  const user = await requireUser();
  const parsed = carSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || "Проверьте поля");
  const p = plate(parsed.data.plate);
  if (!p) return fail("Укажите госномер");

  const busy = db.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.plate, p)).get();
  if (busy && busy.id !== vehicleId) return fail("Автомобиль с таким номером уже в базе");

  const values = {
    clientId,
    plate: p,
    make: parsed.data.make || null,
    model: parsed.data.model || null,
    year: Number(parsed.data.year) || null,
    vin: parsed.data.vin || null,
    mileage: Number(parsed.data.mileage) || null,
    note: parsed.data.note || null,
  };

  let id = vehicleId;
  if (vehicleId) {
    const changed = db
      .update(vehicles)
      .set(values)
      .where(and(eq(vehicles.id, vehicleId), eq(vehicles.clientId, clientId)))
      .run();
    if (!changed.changes) return fail("Автомобиль не найден у этого клиента");
  } else {
    const r = db.insert(vehicles).values(values).returning({ id: vehicles.id }).get();
    id = r.id;
  }

  logAction(user.id, vehicleId ? "vehicle.update" : "vehicle.create", "vehicle", id ?? undefined);
  revalidatePath("/clients");
  revalidatePath(`/clients/${clientId}`);
  return { ok: true, id: id ?? undefined };
}

export async function deleteVehicle(clientId: number, vehicleId: number): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return fail("Удалять автомобили может только администратор");
  const removed = db
    .delete(vehicles)
    .where(and(eq(vehicles.id, vehicleId), eq(vehicles.clientId, clientId)))
    .run();
  if (!removed.changes) return fail("Автомобиль не найден у этого клиента");
  logAction(user.id, "vehicle.delete", "vehicle", vehicleId);
  revalidatePath(`/clients/${clientId}`);
  return { ok: true };
}

/** Личная ссылка клиентского кабинета: /my/<token>. Создаётся один раз. */
export async function clientCabinetLink(
  clientId: number
): Promise<{ ok: boolean; error?: string; url?: string }> {
  const user = await requireUser();
  const client = db.select({ id: clients.id }).from(clients).where(eq(clients.id, clientId)).get();
  if (!client) return { ok: false, error: "Клиент не найден" };
  const token = ensureClientToken(clientId);
  logAction(user.id, "client.cabinet_link", "client", clientId);
  return { ok: true, url: `/my/${token}` };
}

/** Отозвать ссылку кабинета: старый токен перестаёт открываться. */
export async function revokeClientCabinetLink(clientId: number): Promise<Result> {
  const user = await requireUser();
  if (user.role !== "admin") return fail("Отзывает администратор");
  sqlite.prepare("DELETE FROM client_tokens WHERE client_id = ?").run(clientId);
  logAction(user.id, "client.cabinet_revoke", "client", clientId);
  revalidatePath(`/clients/${clientId}`);
  return { ok: true };
}

/**
 * Сгенерировать тестовую базу: клиенты с автомобилями и, по галочке, заказ-наряды.
 * Телефоны и госномера уникальны, поэтому генерацию можно повторять.
 */
export async function generateTestClients(
  formData: FormData
): Promise<Result & { clients?: number; orders?: number }> {
  const me = await requireUser();
  if (me.role !== "admin") return fail("Тестовую базу создаёт администратор");

  const count = Math.min(20, Math.max(1, Number(formData.get("count")) || 5));
  const withOrders = String(formData.get("orders") || "") === "1";
  const hasMaster = Boolean(
    sqlite.prepare("SELECT 1 FROM users WHERE role = 'master' AND active = 1 LIMIT 1").get()
  );
  if (withOrders && !hasMaster) {
    return fail("Для заказ-нарядов нужен мастер — добавьте сотрудника в Настройках");
  }

  const created = generateTestData(sqlite, { count, withOrders });
  logAction(me.id, "clients.generate_test", "client", undefined, created);
  revalidatePath("/clients");
  revalidatePath("/orders");
  revalidatePath("/");
  return { ok: true, ...created };
}
