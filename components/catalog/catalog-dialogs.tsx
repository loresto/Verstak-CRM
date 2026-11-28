"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { saveService, savePart, deleteService, deletePart } from "@/app/(app)/catalog/actions";

type Service = {
  id: number;
  name: string;
  category: string;
  subcategory: string;
  price: number;
  duration: number;
  active: number;
};
type Part = {
  id: number;
  name: string;
  sku: string | null;
  price: number;
  cost: number;
  stock: number;
  minQty: number;
  supplier: string | null;
  active: number;
};

export function ServiceDialog({
  service,
  subcategories = [],
}: {
  service?: Service;
  subcategories?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setError(null); }}>
      <DialogTrigger asChild>
        {service ? (
          <Button variant="ghost" size="icon" title="Изменить">
            <Pencil className="size-3.5" />
          </Button>
        ) : (
          <Button size="sm">
            <Plus className="size-4" /> Работа
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={service ? "Работа" : "Новая работа"} description="Прайс используется в записях и нарядах.">
        <form
          action={(fd) =>
            start(async () => {
              const res = await saveService(service?.id ?? null, fd);
              if (!res.ok) return setError(res.error || "Не сохранилось");
              toast.success(service ? "Работа обновлена" : "Работа добавлена");
              setOpen(false);
              router.refresh();
            })
          }
          className="space-y-4"
        >
          <Field label="Название">
            <Input name="name" defaultValue={service?.name} required autoFocus placeholder="Замена масла" />
          </Field>
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
            <Field label="Категория">
              <Input name="category" defaultValue={service?.category ?? "Работы"} list="svc-cats" />
              <datalist id="svc-cats">
                {["Шиномонтаж", "ТО", "Диагностика", "Тормоза", "Двигатель", "Подвеска", "Электрика", "Климат", "Мойка"].map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Подкатегория" hint="Для шиномонтажа — класс и размер">
              <Input
                name="subcategory"
                defaultValue={service?.subcategory ?? ""}
                list="svc-subs"
                placeholder="Легковые автомобили R15–R16"
              />
              <datalist id="svc-subs">
                {subcategories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Цена, ₽">
              <Input name="price" type="number" min={0} step={50} defaultValue={service?.price ?? 0} required />
            </Field>
            <Field label="Время, мин">
              <Input name="duration" type="number" min={5} step={5} defaultValue={service?.duration ?? 60} required />
            </Field>
          </div>
          <Field label="Активность">
            <Select name="active" defaultValue={service?.active ?? 1}>
              <option value={1}>В прайсе</option>
              <option value={0}>Скрыта</option>
            </Select>
          </Field>

          {error ? <p role="alert" className="form-error">{error}</p> : null}

          <div className="flex justify-between gap-2">
            {service ? (
              <Button
                type="button"
                variant="ghost"
                className="text-danger"
                onClick={() =>
                  start(async () => {
                    const res = await deleteService(service.id);
                    if (!res.ok) return setError(res.error || "Не удалилось");
                    toast.success("Работа скрыта из прайса");
                    setOpen(false);
                    router.refresh();
                  })
                }
              >
                Скрыть
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Отмена</Button>
              <Button type="submit" disabled={pending}>{pending ? "Сохраняем…" : "Сохранить"}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PartDialog({ part }: { part?: Part }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setError(null); }}>
      <DialogTrigger asChild>
        {part ? (
          <Button variant="ghost" size="icon" title="Изменить">
            <Pencil className="size-3.5" />
          </Button>
        ) : (
          <Button size="sm">
            <Plus className="size-4" /> Запчасть
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={part ? "Запчасть" : "Новая запчасть"} description="Цена подставляется в наряд, себестоимость — для маржи.">
        <form
          action={(fd) =>
            start(async () => {
              const res = await savePart(part?.id ?? null, fd);
              if (!res.ok) return setError(res.error || "Не сохранилось");
              toast.success(part ? "Запчасть обновлена" : "Запчасть добавлена");
              setOpen(false);
              router.refresh();
            })
          }
          className="space-y-4"
        >
          <Field label="Название">
            <Input name="name" defaultValue={part?.name} required autoFocus placeholder="Масляный фильтр" />
          </Field>
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
            <Field label="Артикул">
              <Input name="sku" defaultValue={part?.sku ?? ""} />
            </Field>
            <Field label="Остаток">
              <Input name="stock" type="number" min={0} step={1} defaultValue={part?.stock ?? 0} />
            </Field>
            <Field label="Цена продажи, ₽">
              <Input name="price" type="number" min={0} step={10} defaultValue={part?.price ?? 0} required />
            </Field>
            <Field label="Себестоимость, ₽">
              <Input name="cost" type="number" min={0} step={10} defaultValue={part?.cost ?? 0} />
            </Field>
            <Field label="Минимальный остаток">
              <Input name="min_qty" type="number" min={0} step={1} defaultValue={part?.minQty ?? 0} />
            </Field>
            <Field label="Поставщик">
              <Input name="supplier" defaultValue={part?.supplier ?? ""} placeholder="Например, АвтоДеталь" />
            </Field>
          </div>
          <Field label="Активность">
            <Select name="active" defaultValue={part?.active ?? 1}>
              <option value={1}>В наличии</option>
              <option value={0}>Скрыта</option>
            </Select>
          </Field>

          {error ? <p role="alert" className="form-error">{error}</p> : null}

          <div className="flex justify-between gap-2">
            {part ? (
              <Button
                type="button"
                variant="ghost"
                className="text-danger"
                onClick={() =>
                  start(async () => {
                    const res = await deletePart(part.id);
                    if (!res.ok) return setError(res.error || "Не удалилось");
                    toast.success("Запчасть скрыта");
                    setOpen(false);
                    router.refresh();
                  })
                }
              >
                Скрыть
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Отмена</Button>
              <Button type="submit" disabled={pending}>{pending ? "Сохраняем…" : "Сохранить"}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
