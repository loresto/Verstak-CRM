"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Banknote } from "lucide-react";
import { addManualPayment } from "@/app/(app)/cash/actions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { fmtPhone } from "@/lib/utils";

export function ManualPayment({ clients }: { clients: { id: number; name: string; phone: string }[] }) {
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  function submit(fd: FormData) {
    start(async () => {
      const res = await addManualPayment(fd);
      if (!res.ok) {
        toast.error(res.error || "Не получилось принять оплату");
        return;
      }
      toast.success("Оплата принята");
      formRef.current?.reset();
      router.refresh();
    });
  }

  return (
    <Card className="mb-4 p-4">
      <div className="flex items-center gap-2">
        <Banknote className="size-4 text-muted" />
        <h2 className="text-[14px] font-semibold">Принять оплату без наряда</h2>
      </div>
      <p className="mt-1 text-[12px] text-muted">
        Предоплата, аренда или услуга мимо заказ-наряда — сумма попадёт в кассу выбранного дня.
      </p>
      <form
        ref={formRef}
        action={submit}
        className="mt-3 grid gap-3 sm:grid-cols-[140px_150px_1fr_1fr_auto] sm:items-end"
      >
        <Field label="Сумма, ₽">
          <Input name="amount" type="number" min={0.01} step={0.01} required placeholder="1000" />
        </Field>
        <Field label="Способ">
          <Select name="method" defaultValue="cash">
            <option value="cash">Наличные</option>
            <option value="card">Карта</option>
            <option value="transfer">Перевод</option>
          </Select>
        </Field>
        <Field label="Клиент">
          <Select name="client_id" defaultValue="">
            <option value="">Без клиента</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {fmtPhone(c.phone)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Комментарий">
          <Input name="note" maxLength={200} placeholder="За что" />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Принимаем…" : "Принять"}
        </Button>
      </form>
    </Card>
  );
}
