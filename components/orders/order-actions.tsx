"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardList, FileCheck, FileText, Receipt, ScrollText, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import {
  createDocument,
  deleteOrder,
  payOrder,
  setOrderStatus,
} from "@/app/(app)/orders/actions";
import { ORDER_STATUS_LIST, PAYMENTS } from "@/lib/constants";
import { money } from "@/lib/utils";
import { cn } from "@/lib/utils";

export function OrderStatusBar({ orderId, status }: { orderId: number; status: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="flex flex-wrap gap-1.5">
      {ORDER_STATUS_LIST.map((s) => (
        <button
          key={s.value}
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await setOrderStatus(orderId, s.value);
              if (!res.ok) { toast.error(res.error || "Не получилось"); return; }
              toast.success(`Статус: ${s.label}`);
              router.refresh();
            })
          }
          className={cn(
            "h-8 rounded-lg border px-3 text-[12px] transition-colors",
            status === s.value
              ? "border-brand/30 bg-brand-soft font-medium text-brand"
              : "border-line bg-surface text-muted hover:text-ink"
          )}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

export function PayDialog({
  orderId,
  due,
  paid,
}: {
  orderId: number;
  due: number;
  paid: number;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(Math.max(0, due)));
  const [method, setMethod] = useState<string>("cash");
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="w-full">
          <Wallet className="size-4" /> Принять оплату
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Оплата по наряду"
        description={`Оплачено ${money(paid)} из ${money(paid + due)}`}
      >
        <div className="space-y-4">
          <Field label="Сумма, ₽">
            <Input
              type="number"
              min={0}
              step={100}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              autoFocus
            />
          </Field>
          <Field label="Способ оплаты">
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(PAYMENTS).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)} type="button">
              Отмена
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await payOrder(orderId, Number(amount), method);
                  if (!res.ok) { toast.error(res.error || "Не прошло"); return; }
                  toast.success("Оплата принята");
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              Принять
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DocsBar({ orderId }: { orderId: number }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const make = (kind: "act" | "invoice" | "contract" | "upd" | "warranty" | "defect") =>
    start(async () => {
      const res = await createDocument(orderId, kind);
      if (!res.ok) {
        toast.error(res.error || "Не создалось");
        return;
      }
      toast.success(
        res.already
          ? "Такой документ уже создан — он в блоке «Документы»"
          : "Документ создан — откройте его в блоке «Документы»"
      );
      router.refresh();
    });

  return (
    <div className="grid grid-cols-2 gap-1.5">
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => make("act")}>
        <FileText className="size-3.5" /> Акт
      </Button>
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => make("invoice")}>
        <Receipt className="size-3.5" /> Счёт
      </Button>
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => make("contract")}>
        <ScrollText className="size-3.5" /> Договор
      </Button>
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => make("upd")} title="Универсальный передаточный документ">
        <FileCheck className="size-3.5" /> УПД
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() => make("warranty")}
        title="Гарантийный талон к заказ-наряду"
        className="col-span-2"
      >
        <ShieldCheck className="size-3.5" /> Гарантийный талон
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() => make("defect")}
        title="Дефектная ведомость с согласованием работ"
        className="col-span-2"
      >
        <ClipboardList className="size-3.5" /> Дефектная ведомость
      </Button>
    </div>
  );
}

export function DeleteOrderButton({ id }: { id: number }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="danger-ghost"
      size="sm"
      disabled={pending}
      onClick={() => {
        if (!confirm("Удалить наряд вместе с позициями?")) return;
        start(async () => {
          const res = await deleteOrder(id);
          if (!res.ok) { toast.error(res.error || "Не удалилось"); return; }
          toast.success("Наряд удалён");
          router.push("/orders");
        });
      }}
    >
      <Trash2 className="size-3.5" /> Удалить
    </Button>
  );
}
