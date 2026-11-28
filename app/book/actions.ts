"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { allowOnlineRequest, bookOnline, notifyOnlineBooking, serviceById } from "@/lib/online-booking";
import { cabinetByToken } from "@/lib/cabinet";

const schema = z.object({
  name: z.string().trim().min(2, "Укажите имя").max(80, "Слишком длинное имя"),
  phone: z.string().trim().min(10, "Укажите телефон"),
  plate: z.string().trim().max(12).optional().or(z.literal("")),
  make: z.string().trim().max(40).optional().or(z.literal("")),
  model: z.string().trim().max(40).optional().or(z.literal("")),
  comment: z.string().trim().max(400).optional().or(z.literal("")),
  service_id: z.coerce.number().int().positive().optional().or(z.literal(0)),
  vehicle_id: z.coerce.number().int().positive().optional().or(z.literal(0)),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  token: z.string().trim().max(80).optional().or(z.literal("")),
  company: z.string().max(200).optional().or(z.literal("")),
});

function back(params: Record<string, string>): never {
  const qs = new URLSearchParams(params).toString();
  redirect(`/book?${qs}`);
}

export async function submitOnlineBooking(formData: FormData) {
  const raw = Object.fromEntries(formData);
  const parsed = schema.safeParse(raw);
  const serviceId = Number(raw.service_id) || null;
  const token = String(raw.token || "").trim().slice(0, 80);
  // Токен кабинета переносим через все редиректы, чтобы не потерять подстановку данных.
  const keep: Record<string, string> = token ? { token } : {};

  if (!parsed.success) {
    back({
      service: serviceId ? String(serviceId) : "",
      date: String(raw.date || ""),
      error: parsed.error.issues[0]?.message || "Проверьте поля",
      ...keep,
    });
  }
  const d = parsed.data;

  // Ловушка для ботов: поле скрыто от людей. Отвечаем «успехом», но ничего не пишем.
  if (d.company) {
    back({ service: String(serviceId || ""), date: d.date, time: d.time, ok: "1", ...keep });
  }

  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "";
  const ip = forwarded.trim() || "local";

  if (!allowOnlineRequest(ip)) {
    back({
      service: String(serviceId || ""),
      date: d.date,
      error: "Слишком много заявок с вашего адреса. Позвоните в сервис — запишем вручную",
      ...keep,
    });
  }

  // Запись из кабинета: привязываемся к клиенту этого токена и к его автомобилю.
  const cabinet = token ? cabinetByToken(token) : null;

  const res = bookOnline({
    name: d.name,
    phone: d.phone,
    plate: d.plate || "",
    make: d.make || "",
    model: d.model || "",
    comment: d.comment || "",
    serviceId,
    date: d.date,
    time: d.time,
    ip,
    clientId: cabinet?.client.id ?? null,
    vehicleId: Number(d.vehicle_id) || null,
  });

  if (!res.ok) {
    back({ service: String(serviceId || ""), date: d.date, error: res.error, ...keep });
  }

  void notifyOnlineBooking(res.id);
  revalidatePath("/bookings");
  revalidatePath("/");

  const service = serviceById(serviceId);
  back({
    ok: "1",
    service: String(serviceId || ""),
    name: service?.name || "ремонт",
    date: d.date,
    time: d.time,
    ...keep,
  });
}