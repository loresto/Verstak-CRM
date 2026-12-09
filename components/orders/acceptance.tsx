"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveAcceptance } from "@/app/(app)/orders/actions";

export const ACCEPTANCE_ITEMS = [
  { key: "keys", label: "Ключи приняты" },
  { key: "docs", label: "Документы в машине" },
  { key: "wheels", label: "Шины и диски на месте" },
  { key: "damage", label: "Повреждения отмечены" },
  { key: "things", label: "Вещи в салоне" },
  { key: "wash", label: "Нужна мойка" },
];

export type AcceptanceData = {
  items: Record<string, boolean>;
  comment: string;
  at?: string;
  by?: string;
};

export function Acceptance({
  orderId,
  data,
  damages = 0,
}: {
  orderId: number;
  data: AcceptanceData | null;
  /** Отмечено повреждений на схеме — напоминаем поставить галочку в чек-листе. */
  damages?: number;
}) {
  const router = useRouter();
  const [items, setItems] = useState<Record<string, boolean>>(data?.items ?? {});
  const [comment, setComment] = useState(data?.comment ?? "");
  const [pending, start] = useTransition();

  const checked = Object.values(items).filter(Boolean).length;
  const damageHint = damages > 0 && !items.damage;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
        <ShieldCheck className="size-3.5" />
        Отметьте, что приняли у клиента. {checked} из {ACCEPTANCE_ITEMS.length}
        {data?.at ? (
          <span className="ml-auto rounded-full bg-success-soft px-2 py-0.5 text-[10.5px] text-success">
            принят {data.at.slice(0, 10)} · {data.by || "—"}
          </span>
        ) : null}
      </div>

      {damageHint ? (
        <p className="rounded-lg bg-warning-soft px-2.5 py-2 text-[11.5px] leading-relaxed text-warning">
          На схеме отмечено повреждений: {damages} — поставьте галочку «Повреждения отмечены».
        </p>
      ) : null}

      <div className="grid gap-1.5 grid-cols-1 sm:grid-cols-2">
        {ACCEPTANCE_ITEMS.map((it) => (
          <label
            key={it.key}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-[12.5px] transition hover:bg-surface-hover"
          >
            <input
              type="checkbox"
              checked={Boolean(items[it.key])}
              onChange={(e) => setItems((prev) => ({ ...prev, [it.key]: e.target.checked }))}
              className="size-4 rounded border-line accent-success-bright"
            />
            {it.label}
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Комментарий: скол на капоте, пустой бак и т.п."
          className="h-9 flex-1"
        />
        <Button
          type="button"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await saveAcceptance(orderId, { items, comment });
              if (!res.ok) {
                toast.error(res.error || "Не сохранилось");
                return;
              }
              toast.success("Приёмка сохранена");
              router.refresh();
            })
          }
        >
          <CheckCircle2 className="size-4" /> Сохранить приёмку
        </Button>
      </div>
    </div>
  );
}
