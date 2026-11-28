"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FlaskConical } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { generateTestClients } from "@/app/(app)/clients/actions";

/** Тестовая база: клиенты с автомобилями и заказ-нарядами в один клик. */
export function GenerateTestClients() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [withOrders, setWithOrders] = useState(true);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" title="Сгенерировать тестовых клиентов и наряды">
          <FlaskConical className="size-4" /> Тестовые
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Тестовая база"
        description="Клиенты с автомобилями и номерами. Телефоны и госномера уникальны — можно нажимать несколько раз."
      >
        <form
          action={(fd) =>
            start(async () => {
              const res = await generateTestClients(fd);
              if (!res.ok) return setError(res.error || "Не получилось");
              toast.success(
                `Клиентов: ${res.clients || 0}${res.orders ? ` · нарядов: ${res.orders}` : ""}`
              );
              setOpen(false);
              router.refresh();
            })
          }
          className="space-y-4"
        >
          <Field label="Сколько клиентов" hint="От 1 до 20">
            <Input name="count" type="number" min={1} max={20} defaultValue={5} required />
          </Field>
          <input type="hidden" name="orders" value={withOrders ? "1" : "0"} />
          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={withOrders}
              onChange={(e) => setWithOrders(e.target.checked)}
            />
            Создать заказ-наряды (по одному на клиента)
          </label>
          {error ? (
            <p role="alert" className="form-error">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Создаём…" : "Сгенерировать"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
