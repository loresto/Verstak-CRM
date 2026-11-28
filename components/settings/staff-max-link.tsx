"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Link2, Copy, Loader2, Unlink } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { createStaffMaxCode, unlinkStaffMax } from "@/app/(app)/settings/actions";

/**
 * Привязка профиля сотрудника к MAX: администратор выдаёт код,
 * мастер открывает ссылку в MAX (или присылает код боту) — и получает меню мастера.
 */
export function StaffMaxLink({ userId, maxId }: { userId: number; maxId: string | null }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [info, setInfo] = useState<{ code: string; link: string; qr: string } | null>(null);
  const router = useRouter();

  if (maxId) {
    return (
      <div className="flex items-center justify-end gap-1">
        <span className="whitespace-nowrap text-[11.5px] text-success" title={`MAX ID ${maxId}`}>
          MAX ✓
        </span>
        <Button
          variant="ghost"
          size="icon"
          title="Отвязать MAX"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await unlinkStaffMax(userId);
              if (!res.ok) {
                toast.error(res.error || "Не получилось");
                return;
              }
              toast.success("MAX отвязан");
              router.refresh();
            })
          }
        >
          <Unlink className="size-3.5" />
        </Button>
      </div>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setInfo(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" title="Привязать профиль в MAX">
          <Link2 className="size-3.5" /> MAX
        </Button>
      </DialogTrigger>
      <DialogContent title="Привязка к MAX" description="Мастер получит свои работы, зарплату и записи прямо в мессенджере">
        {info ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-surface-sunken p-4 text-center">
              <p className="text-[11.5px] text-muted">Мастер наводит камеру на QR — ссылка живёт 15 минут</p>
              <img
                src={info.qr}
                alt={`QR-код для привязки: ${info.code}`}
                width={200}
                height={200}
                className="mx-auto mt-2 size-[200px] rounded-lg"
              />
              <p className="mt-2 text-[11.5px] text-muted">Код для ручного ввода</p>
              <p className="font-mono text-[19px] font-semibold tracking-[0.2em]">{info.code}</p>
            </div>
            <p className="text-[12.5px] text-muted">
              Мастер сканирует QR камерой телефона и нажимает «Старт» в MAX. Если камера не работает — пусть
              отправит боту <span className="font-mono">staff-{info.code}</span> или откроет ссылку ниже.
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(info.link);
                  toast.success("Ссылка скопирована");
                } catch {
                  toast.error("Не удалось скопировать — выделите ссылку вручную");
                }
              }}
            >
              <Copy className="size-4" /> Скопировать ссылку
            </Button>
            <p className="break-all font-mono text-[11px] text-muted">{info.link}</p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-[12.5px] text-muted">
              Выдайте одноразовый код — по нему MAX-аккаунт сотрудника привяжется к его профилю в CRM.
            </p>
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await createStaffMaxCode(userId);
                  if (!res.ok) {
                    toast.error(res.error || "Не получилось");
                    return;
                  }
                  setInfo({ code: res.code, link: res.link, qr: res.qr });
                  router.refresh();
                })
              }
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}
              Получить код
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
