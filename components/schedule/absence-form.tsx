"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { addAbsence } from "@/app/(app)/schedule/actions";

const KINDS = [
  { value: "vacation", label: "Отпуск" },
  { value: "sick", label: "Больничный" },
  { value: "off", label: "Выходной" },
];

export function AbsenceForm({
  masters,
  today,
}: {
  masters: { id: number; name: string }[];
  today: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();

  function submit(formData: FormData) {
    start(async () => {
      const res = await addAbsence(formData);
      if (!res.ok) {
        toast.error(res.error || "Не сохранилось");
        return;
      }
      toast.success("Отсутствие добавлено");
      formRef.current?.reset();
      router.refresh();
    });
  }

  return (
    <form ref={formRef} action={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
      <Field label="Мастер" className="lg:col-span-2">
        <Select name="user_id" required defaultValue="">
          <option value="" disabled>
            Выберите мастера
          </option>
          {masters.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="С">
        <Input type="date" name="date_from" required defaultValue={today} />
      </Field>
      <Field label="По">
        <Input type="date" name="date_to" required defaultValue={today} />
      </Field>
      <Field label="Причина">
        <Select name="kind" defaultValue="vacation">
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Комментарий">
        <Input name="note" maxLength={200} placeholder="необязательно" />
      </Field>
      <div className="sm:col-span-2 lg:col-span-6">
        <Button type="submit" size="sm" disabled={pending}>
          <CalendarOff className="size-4" /> Добавить отсутствие
        </Button>
      </div>
    </form>
  );
}
