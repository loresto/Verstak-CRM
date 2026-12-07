"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, Link2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createPayLink, sendPayLink } from "@/app/(app)/orders/actions";

/**
 * Ссылка на оплату для клиента: /pay/<токен>. Токен — как пароль,
 * поэтому показываем ссылку только сотрудникам и не кладём в логи.
 */
export function PayLink({
  orderId,
  token,
  claimedAt,
  canEdit,
}: {
  orderId: number;
  token: string | null;
  claimedAt: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [linkToken, setLinkToken] = useState(token || "");
  const [copied, setCopied] = useState(false);
  const [claimed, setClaimed] = useState(Boolean(claimedAt));
  const [pending, start] = useTransition();

  const url = linkToken ? `/pay/${linkToken}` : "";
  const absolute = linkToken
    ? `${typeof window !== "undefined" ? window.location.origin : ""}${url}`
    : "";

  function make() {
    start(async () => {
      const res = await createPayLink(orderId);
      if (!res.ok || !res.token) {
        toast.error(res.error || "Не получилось создать ссылку");
        return;
      }
      setLinkToken(res.token);
      router.refresh();
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(absolute);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Скопируйте ссылку вручную");
    }
  }

  function send() {
    start(async () => {
      const res = await sendPayLink(orderId);
      if (!res.ok) toast.error(res.error || "Не отправилось");
      else toast.success("Ссылка отправлена клиенту в MAX");
    });
  }

  if (!canEdit) return null;

  return (
    <div className="mt-3 rounded-xl border border-line p-3">
      <p className="flex items-center gap-1.5 text-[11.5px] text-muted">
        <Link2 className="size-3.5" /> Ссылка на оплату
      </p>
      {linkToken ? (
        <>
          <div className="mt-2 flex gap-1.5">
            <Input readOnly value={url} className="h-8 font-mono text-[11.5px]" />
            <Button type="button" size="sm" variant="secondary" onClick={copy} title="Скопировать ссылку">
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={send} disabled={pending} title="Отправить в MAX">
              <Send className="size-3.5" />
            </Button>
          </div>
          <p className="mt-1.5 text-[11px] text-muted">
            Клиент откроет страницу без входа: сумма, реквизиты СБП и QR.
          </p>
          {claimed ? (
            <p className="mt-2 rounded-lg bg-warning-soft px-2.5 py-1.5 text-[11.5px] text-warning">
              Клиент нажал «Я оплатил». Проверьте поступление и подтвердите оплату.
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="mt-1 text-[11.5px] text-muted">
            Постоянная ссылка для этого наряда: сумма, СБП и QR. Можно отправить в MAX.
          </p>
          <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={make} disabled={pending}>
            <Link2 className="size-3.5" /> Создать ссылку на оплату
          </Button>
        </>
      )}
    </div>
  );
}
