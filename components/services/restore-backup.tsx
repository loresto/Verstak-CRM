"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { restoreFromBackup } from "@/app/(app)/services/actions";

/** Восстановление базы из копии: подтверждение словом и автоматическая копия текущей. */
export function RestoreBackupButton({ name, createdAt }: { name: string; createdAt: string }) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function run() {
    if (word.trim().toUpperCase() !== "ВОССТАНОВИТЬ") {
      setError("Напишите слово ВОССТАНОВИТЬ");
      return;
    }
    setError(null);
    start(async () => {
      const res = await restoreFromBackup(name);
      if (!res.ok) {
        setError(res.error || "Не получилось восстановить");
        return;
      }
      toast.success("База восстановлена. Войдите заново.");
      // Сессии из копии недействительны — отправляем на вход.
      window.setTimeout(() => window.location.assign("/login"), 600);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          setWord("");
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-[12px] text-muted hover:text-danger"
        >
          <RotateCcw className="size-3.5" /> Восстановить
        </button>
      </DialogTrigger>
      <DialogContent
        title="Восстановить базу из копии"
        description={`Копия ${name} от ${createdAt}.`}
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-warning-soft px-3 py-2.5 text-[12px] leading-relaxed text-warning">
            Всё, что сделано после этой копии, будет потеряно: наряды, оплаты, клиенты, настройки.
            Текущая база сначала сохранится отдельной копией «before-restore» — откатиться можно
            будет из этого же списка.
          </div>
          <Field label="Напишите ВОССТАНОВИТЬ" hint="Защита от случайного нажатия">
            <Input value={word} onChange={(e) => setWord(e.target.value)} placeholder="ВОССТАНОВИТЬ" />
          </Field>
          {error ? <p role="alert" className="form-error">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button type="button" disabled={pending} onClick={run}>
              {pending ? "Восстанавливаем…" : "Восстановить базу"}
            </Button>
          </div>
          <p className="text-[11px] text-muted">
            После восстановления все сотрудники выходят из системы — войдите своим логином.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
