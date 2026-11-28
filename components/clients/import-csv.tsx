"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { importClientsCsv } from "@/app/(app)/clients/actions";

export function ImportClientsCsv() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setError(null); }}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" title="Загрузить клиентов из CSV">
          <Upload className="size-4" /> Импорт
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Импорт клиентов"
        description="CSV из Excel: Имя;Телефон;Email;Заметка. Совпадение по телефону обновляет карточку."
      >
        <form
          action={(fd) =>
            start(async () => {
              const res = await importClientsCsv(fd);
              if (!res.ok) return setError(res.error || "Не получилось");
              toast.success(`Добавлено: ${res.created || 0} · обновлено: ${res.updated || 0}`);
              setOpen(false);
              router.refresh();
            })
          }
          className="space-y-4"
        >
          <Field label="Файл CSV" hint="Первая строка с заголовками допускается">
            <Input name="file" type="file" accept=".csv,text/csv" required />
          </Field>
          {error ? <p role="alert" className="form-error">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Отмена</Button>
            <Button type="submit" disabled={pending}>{pending ? "Загружаем…" : "Импортировать"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
