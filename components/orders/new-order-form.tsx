"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Save, Car } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { createOrder } from "@/app/(app)/orders/actions";
import { DiscountField, type DiscountMode } from "@/components/orders/discount-field";
import type { ClientOption } from "@/lib/queries";
import { fmtPhone, money } from "@/lib/utils";
import { groupServices } from "@/lib/catalog";

type Item = { key: string; kind: "service" | "part"; refId: number | null; name: string; qty: number; price: number; cost: number };

export function NewOrderForm({
  clients,
  masters,
  services,
  parts,
  initialClientId,
}: {
  clients: ClientOption[];
  masters: { id: number; name: string; color: string }[];
  services: { id: number; name: string; price: number; category: string; subcategory: string }[];
  parts: { id: number; name: string; price: number; cost: number; stock: number }[];
  initialClientId?: number;
}) {
  const router = useRouter();
  const [clientId, setClientId] = useState<string>(initialClientId ? String(initialClientId) : "");
  const [items, setItems] = useState<Item[]>([]);
  const [disc, setDisc] = useState<{ mode: DiscountMode; value: number }>(() => {
    const clientDiscount = clients.find((c) => c.id === initialClientId)?.discount_pct ?? 0;
    return clientDiscount > 0
      ? { mode: "pct", value: clientDiscount }
      : { mode: "amount", value: 0 };
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const client = clients.find((c) => String(c.id) === clientId);
  const subtotal = items.reduce((s, i) => s + i.qty * i.price, 0);
  const discount = disc.mode === "pct" ? Math.round((subtotal * disc.value) / 100) : disc.value;
  const total = Math.max(0, subtotal - discount);

  function add(kind: "service" | "part", value: string) {
    if (!value) return;
    const id = Number(value);
    if (kind === "service") {
      const s = services.find((x) => x.id === id);
      if (!s) return;
      setItems((prev) => [
        ...prev,
        { key: crypto.randomUUID(), kind, refId: s.id, name: s.name, qty: 1, price: s.price, cost: 0 },
      ]);
    } else {
      const p = parts.find((x) => x.id === id);
      if (!p) return;
      setItems((prev) => [
        ...prev,
        { key: crypto.randomUUID(), kind, refId: p.id, name: p.name, qty: 1, price: p.price, cost: p.cost },
      ]);
    }
  }

  function patch(key: string, patch: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  }

  function onSubmit(formData: FormData) {
    formData.set("items", JSON.stringify(items.map((i) => ({ ...i, key: undefined }))));
    start(async () => {
      const res = await createOrder(formData);
      if (res && !res.ok) {
        setError(res.error || "Не сохранилось");
        toast.error(res.error || "Не сохранилось");
        router.refresh();
      }
    });
  }

  return (
    <form action={onSubmit} className="grid gap-4 grid-cols-1 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Card className="p-5">
          <h2 className="mb-4 text-[15px] font-semibold">Клиент и автомобиль</h2>
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
            <Field label="Клиент">
              <Select
                name="client_id"
                required
                value={clientId}
                onChange={(e) => {
                  const nextClientId = e.target.value;
                  setClientId(nextClientId);
                  const clientDiscount = clients.find((c) => String(c.id) === nextClientId)?.discount_pct ?? 0;
                  setDisc(
                    clientDiscount > 0
                      ? { mode: "pct", value: clientDiscount }
                      : { mode: "amount", value: 0 }
                  );
                }}
              >
                <option value="">Выберите клиента</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {fmtPhone(c.phone)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Автомобиль">
              <Select name="vehicle_id" key={clientId} defaultValue="">
                <option value="">Без автомобиля</option>
                {(client?.cars ?? []).map((car) => (
                  <option key={car.id} value={car.id}>
                    {car.plate} {[car.make, car.model].filter(Boolean).join(" ")}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {client && client.cars.length === 0 ? (
            <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-muted">
              <Car className="size-3.5" /> У клиента нет автомобиля — добавьте его в карточке клиента.
            </p>
          ) : null}
          <div className="mt-4 grid gap-4 grid-cols-1 sm:grid-cols-2">
            <Field label="Пробег, км">
              <Input name="mileage" type="number" min={0} placeholder="0" />
            </Field>
            <Field label="Жалоба клиента">
              <Input name="complaint" placeholder="Стук спереди, скрип тормозов" />
            </Field>
          </div>
        </Card>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
            <h2 className="text-[15px] font-semibold">Работы и запчасти</h2>
            <div className="flex flex-wrap gap-2">
              <Select
                className="h-8 w-[220px] text-[12.5px]"
                value=""
                onChange={(e) => {
                  add("service", e.target.value);
                  e.currentTarget.value = "";
                }}
              >
                <option value="">+ Работа из прайса</option>
                {groupServices(services).map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.items.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {s.price.toLocaleString("ru-RU")} ₽
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
              <Select
                className="h-8 w-[200px] text-[12.5px]"
                value=""
                onChange={(e) => {
                  add("part", e.target.value);
                  e.currentTarget.value = "";
                }}
              >
                <option value="">+ Запчасть</option>
                {parts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.price.toLocaleString("ru-RU")} ₽
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="border-t border-line">
            {items.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-[13px] font-medium">Позиций пока нет</p>
                <p className="mt-1 text-[12px] text-muted">
                  Добавьте работы из прайса или впишите запчасть — сумма посчитается сама.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {items.map((i) => (
                  <div key={i.key} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                    <span className="min-w-[140px] flex-1 truncate text-[13px]">
                      <span className="mr-1.5 text-[10px] uppercase text-muted">
                        {i.kind === "part" ? "запч." : "раб."}
                      </span>
                      {i.name}
                    </span>
                    <Input
                      type="number"
                      min={0.01}
                      step={0.5}
                      value={i.qty}
                      onChange={(e) => patch(i.key, { qty: Number(e.target.value) || 1 })}
                      className="h-8 w-16 text-right"
                      aria-label="Количество"
                    />
                    <Input
                      type="number"
                      min={0}
                      step={10}
                      value={i.price}
                      onChange={(e) => patch(i.key, { price: Number(e.target.value) || 0 })}
                      className="h-8 w-24 text-right"
                      aria-label="Цена"
                    />
                    <span className="w-24 text-right text-[13px] font-medium tabular-nums">
                      {money(i.qty * i.price)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-muted hover:text-danger"
                      onClick={() => setItems((prev) => prev.filter((x) => x.key !== i.key))}
                      aria-label="Убрать позицию"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <Field label="Примечание к наряду">
            <Textarea name="note" placeholder="Внутренние заметки, договорённости с клиентом" />
          </Field>
        </Card>
      </div>

      <div className="space-y-4">
        <Card className="p-5">
          <h2 className="mb-4 text-[15px] font-semibold">Исполнитель и оплата</h2>
          <Field label="Мастер">
            <Select name="master_id" required defaultValue={masters[0]?.id}>
              {masters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <DiscountField
            className="mt-3"
            subtotal={subtotal}
            mode={disc.mode}
            value={disc.value}
            onChange={setDisc}
          />

          <div className="mt-4 space-y-2 border-t border-line pt-4 text-[13px]">
            <div className="flex justify-between text-muted">
              <span>Работы и запчасти</span>
              <span className="tabular-nums">{money(subtotal)}</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Скидка</span>
              <span className="tabular-nums">−{money(discount)}</span>
            </div>
            <div className="flex justify-between text-[15px] font-semibold">
              <span>Итого</span>
              <span className="tabular-nums">{money(total)}</span>
            </div>
          </div>

          {error ? (
            <p role="alert" className="form-error mt-3">{error}</p>
          ) : null}

          <Button type="submit" className="mt-4 w-full" size="lg" disabled={pending || items.length === 0}>
            <Save className="size-4" />
            {pending ? "Создаём…" : "Создать наряд"}
          </Button>
          <p className="mt-2 text-center text-[11px] text-muted">
            Номер присвоится автоматически, наряд появится в списке работ.
          </p>
        </Card>
      </div>
    </form>
  );
}
