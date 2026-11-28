"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Car, Pencil, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { saveVehicle, deleteVehicle } from "@/app/(app)/clients/actions";
import type { VehicleRow } from "@/lib/types";

export function VehicleDialog({
  clientId,
  vehicle,
}: {
  clientId: number;
  vehicle?: VehicleRow;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function onSubmit(formData: FormData) {
    start(async () => {
      const res = await saveVehicle(clientId, vehicle?.id ?? null, formData);
      if (!res.ok) {
        setError(res.error || "Не сохранилось");
        return;
      }
      setError(null);
      setOpen(false);
      toast.success(vehicle ? "Автомобиль обновлён" : "Автомобиль добавлен");
      router.refresh();
    });
  }

  function onDelete() {
    if (!vehicle) return;
    if (!confirm(`Удалить автомобиль ${vehicle.plate}?`)) return;
    start(async () => {
      const res = await deleteVehicle(clientId, vehicle.id);
      if (!res.ok) return setError(res.error || "Не удалилось");
      setOpen(false);
      toast.success("Автомобиль удалён");
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setError(null); }}>
      <DialogTrigger asChild>
        {vehicle ? (
          <Button variant="ghost" size="icon" title="Изменить автомобиль">
            <Pencil className="size-3.5" />
          </Button>
        ) : (
          <Button size="sm" variant="secondary">
            <Plus className="size-4" /> Автомобиль
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        title={vehicle ? "Автомобиль" : "Новый автомобиль"}
        description={vehicle ? vehicle.plate : "Добавьте машину к карточке клиента"}
      >
        <form action={onSubmit} className="space-y-4">
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
            <Field label="Госномер">
              <Input name="plate" defaultValue={vehicle?.plate ?? ""} required className="uppercase" placeholder="А123ВС77" />
            </Field>
            <Field label="Пробег, км">
              <Input name="mileage" type="number" defaultValue={vehicle?.mileage ?? ""} min={0} />
            </Field>
            <Field label="Марка">
              <Input name="make" defaultValue={vehicle?.make ?? ""} placeholder="Toyota" />
            </Field>
            <Field label="Модель">
              <Input name="model" defaultValue={vehicle?.model ?? ""} placeholder="Camry" />
            </Field>
            <Field label="Год">
              <Input name="year" type="number" defaultValue={vehicle?.year ?? ""} min={1950} max={2030} />
            </Field>
            <Field label="VIN">
              <Input name="vin" defaultValue={vehicle?.vin ?? ""} className="uppercase" maxLength={17} />
            </Field>
          </div>
          <Field label="Заметка">
            <Input name="note" defaultValue={vehicle?.note ?? ""} placeholder="Комплектация, особенности" />
          </Field>

          {error ? (
            <p role="alert" className="form-error">{error}</p>
          ) : null}

          <div className="flex items-center justify-between gap-2 pt-1">
            {vehicle ? (
              <Button type="button" variant="danger-ghost" onClick={onDelete} disabled={pending}>
                Удалить
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Отмена
              </Button>
              <Button type="submit" disabled={pending}>
                <Car className="size-4" />
                {pending ? "Сохраняем…" : "Сохранить"}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
