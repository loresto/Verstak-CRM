"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { DiscountField, type DiscountMode } from "@/components/orders/discount-field";
import { updateOrder } from "@/app/(app)/orders/actions";
import type { ClientOption } from "@/lib/queries";
import type { OrderFull } from "@/lib/types";

export function OrderEditDialog({
  order,
  clients,
  masters,
}: {
  order: OrderFull;
  clients: ClientOption[];
  masters: { id: number; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState(String(order.client_id ?? ""));
  const [disc, setDisc] = useState<{ mode: DiscountMode; value: number }>({
    mode: order.discount_pct > 0 ? "pct" : "amount",
    value: order.discount_pct > 0 ? order.discount_pct : order.discount,
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const selectedClient =
    clients.find((c) => String(c.id) === clientId) ||
    clients.find((c) => String(c.id) === String(order.client_id));

  function onSubmit(formData: FormData) {
    start(async () => {
      const res = await updateOrder(order.id, formData);
      if (!res.ok) return setError(res.error || "Не сохранилось");
      setError(null);
      setOpen(false);
      toast.success("Наряд обновлён");
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          <Pencil className="size-3.5" /> Изменить
        </Button>
      </DialogTrigger>
      <DialogContent title={`Наряд ${order.number}`} description="Клиент, автомобиль и условия" wide>
        <form action={onSubmit} className="space-y-4">
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
            <Field label="Клиент">
              <Select
                name="client_id"
                required
                value={clientId || String(order.client_id ?? "")}
                onChange={(e) => setClientId(e.target.value)}
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Автомобиль">
              <Select name="vehicle_id" key={clientId} defaultValue={order.vehicle_id ?? ""}>
                <option value="">Без автомобиля</option>
                {(selectedClient?.cars ?? []).map((car) => (
                  <option key={car.id} value={car.id}>
                    {car.plate} {[car.make, car.model].filter(Boolean).join(" ")}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
            <Field label="Мастер">
              <Select name="master_id" defaultValue={order.master_id ?? masters[0]?.id}>
                {masters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Пробег, км">
              <Input name="mileage" type="number" min={0} defaultValue={order.mileage ?? ""} />
            </Field>
            <DiscountField
              subtotal={order.subtotal}
              mode={disc.mode}
              value={disc.value}
              onChange={setDisc}
            />
          </div>
          <Field label="Жалоба клиента">
            <Input name="complaint" defaultValue={order.complaint ?? ""} />
          </Field>
          <Field label="Примечание">
            <Textarea name="note" defaultValue={order.note ?? ""} />
          </Field>

          {error ? (
            <p role="alert" className="form-error">{error}</p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Сохраняем…" : "Сохранить"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
