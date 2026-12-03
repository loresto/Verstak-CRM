"use client";

import { useState, useTransition } from "react";
import { Copy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { clientCabinetLink, revokeClientCabinetLink } from "@/app/(app)/clients/actions";

/**
 * Личная ссылка клиентского кабинета. Токен создаётся при первом нажатии
 * и дальше не меняется — ссылку можно отправить клиенту в MAX или SMS.
 */
export function CabinetLinkButton({ id }: { id: number }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [pending, start] = useTransition();
  const [revoking, startRevoke] = useTransition();

  function load() {
    start(async () => {
      const res = await clientCabinetLink(id);
      if (!res.ok || !res.url) {
        toast.error(res.error || "Не удалось получить ссылку");
        return;
      }
      const full = `${window.location.origin}${res.url}`;
      setUrl(full);
      setOpen(true);
      try {
        await navigator.clipboard.writeText(full);
        toast.success("Ссылка скопирована");
      } catch {
        toast.message("Скопируйте ссылку из окна");
      }
    });
  }

  function revoke() {
    if (!confirm("Отозвать ссылку? Старая перестанет открываться, новую можно создать снова.")) return;
    startRevoke(async () => {
      const res = await revokeClientCabinetLink(id);
      if (!res.ok) {
        toast.error(res.error || "Не удалось отозвать ссылку");
        return;
      }
      setUrl("");
      setOpen(false);
      toast.success("Ссылка отозвана");
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Ссылка скопирована");
    } catch {
      toast.error("Браузер не дал доступ к буферу — выделите ссылку вручную");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="secondary" size="sm" onClick={load} disabled={pending}>
        <Link2 className="size-4" />
        <span className="hidden sm:inline">Кабинет</span>
      </Button>
      <DialogContent
        title="Кабинет клиента"
        description="Личная ссылка: клиент видит свои записи, историю работ и документы."
      >
        <Input
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Ссылка на кабинет"
        />
        <div className="mt-3 flex items-center gap-2">
          <Button onClick={copy} size="sm">
            <Copy className="size-4" /> Скопировать
          </Button>
          <span className="text-[11.5px] text-muted">Ссылку можно отозвать в любой момент.</span>
          <Button onClick={revoke} size="sm" variant="ghost" disabled={revoking} className="ml-auto">
            Отозвать
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
