"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { createClient, updateClient } from "@/app/(app)/clients/actions";
import type { ClientRow } from "@/lib/types";

export function ClientDialog({
  client,
  trigger,
}: {
  client?: ClientRow;
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"person" | "company">(client?.kind ?? "person");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function onSubmit(formData: FormData) {
    start(async () => {
      const res = client ? await updateClient(client.id, formData) : await createClient(formData);
      if (!res.ok) {
        setError(res.error || "Не сохранилось");
        return;
      }
      setError(null);
      setOpen(false);
      toast.success(client ? "Клиент обновлён" : "Клиент добавлен");
      if (res.warning) toast.warning(res.warning, { duration: 8000 });
      router.refresh();
      if (!client && res.id) router.push(`/clients/${res.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setError(null); }}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Plus className="size-4" /> Клиент
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        title={client ? "Редактировать клиента" : "Новый клиент"}
        description={client ? client.phone : "Клиент и автомобиль создаются за один шаг."}
      >
        <form action={onSubmit} className="space-y-4">
          <input type="hidden" name="kind" value={kind} />
          <div>
            <p className="mb-1.5 text-[12px] font-medium tracking-wide text-muted">Тип клиента</p>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface-hover p-1">
              {([
                ["person", "Физлицо"],
                ["company", "Организация"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setKind(value)}
                  className={
                    "h-8 rounded-lg text-[12.5px] transition " +
                    (kind === value ? "bg-surface font-medium text-ink shadow-sm" : "text-muted hover:text-ink")
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
            <Field label={kind === "company" ? "Название организации" : "Имя"}>
              <Input
                name="name"
                defaultValue={client?.name ?? ""}
                required
                autoFocus
                placeholder={kind === "company" ? "ООО «Ромашка»" : "Алексей Смирнов"}
              />
            </Field>
            <Field label="Телефон">
              <Input name="phone" defaultValue={client?.phone ?? ""} required placeholder="+7 900 000-00-00" />
            </Field>
          </div>

          {kind === "company" ? (
            <div className="space-y-4 rounded-xl border border-dashed border-line bg-surface-hover p-4">
              <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
                <Field label="ИНН">
                  <Input name="inn" defaultValue={client?.inn ?? ""} inputMode="numeric" maxLength={12} placeholder="10 или 12 цифр" />
                </Field>
                <Field label="КПП">
                  <Input name="kpp" defaultValue={client?.kpp ?? ""} inputMode="numeric" maxLength={9} placeholder="9 цифр" />
                </Field>
                <Field label="ОГРН / ОГРНИП">
                  <Input name="ogrn" defaultValue={client?.ogrn ?? ""} inputMode="numeric" maxLength={15} placeholder="13 или 15 цифр" />
                </Field>
              </div>
              <Field label="Юридический адрес">
                <Input name="legal_address" defaultValue={client?.legal_address ?? ""} placeholder="Индекс, город, улица, дом" />
              </Field>
              <Field label="Контактное лицо">
                <Input name="contact_name" defaultValue={client?.contact_name ?? ""} placeholder="Имя, должность" />
              </Field>
            </div>
          ) : null}

          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
            <Field label="E-mail">
              <Input name="email" type="email" defaultValue={client?.email ?? ""} placeholder="необязательно" />
            </Field>
            <Field label="Скидка, %" hint="Постоянная скидка этого клиента">
              <Input
                name="discount_pct"
                type="number"
                min={0}
                max={100}
                step={0.5}
                defaultValue={client?.discount_pct ?? 0}
              />
            </Field>
          </div>
          {!client ? (
            <div className="rounded-xl border border-dashed border-line bg-surface-hover p-4">
              <p className="mb-3 text-[12px] font-medium text-muted">Автомобиль (необязательно)</p>
              <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
                <Input name="car_plate" placeholder="Госномер, А123ВС77" className="uppercase" />
                <Input name="car_year" type="number" placeholder="Год выпуска" min={1950} max={2030} />
                <Input name="car_make" placeholder="Марка" />
                <Input name="car_model" placeholder="Модель" />
              </div>
            </div>
          ) : null}
          <Field label="Теги" hint="Через запятую: такси, корпоративный, только ТО">
            <Input name="tags" defaultValue={client?.tags ?? ""} placeholder="такси, корпоративный" />
          </Field>
          <Field label="Заметка">
            <Textarea name="note" defaultValue={client?.note ?? ""} placeholder="Особенности клиента, договорённости" />
          </Field>

          {error ? (
            <p role="alert" className="form-error">{error}</p>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Сохраняем…" : client ? "Сохранить" : "Добавить клиента"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditClientButton({ client }: { client: ClientRow }) {
  return (
    <ClientDialog
      client={client}
      trigger={
        <Button variant="secondary" size="sm">
          <Pencil className="size-3.5" /> Изменить
        </Button>
      }
    />
  );
}
