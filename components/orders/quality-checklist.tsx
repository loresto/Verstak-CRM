"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BadgeCheck, CircleAlert } from "lucide-react";
import { toggleChecklist } from "@/app/(app)/orders/actions";
import { QUALITY_ITEMS } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** Чек-лист перед выдачей: без всех пунктов наряд нельзя закрыть. */
export function QualityChecklist({
  orderId,
  done,
  canEdit,
}: {
  orderId: number;
  done: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [checked, setChecked] = useState<string[]>(done);
  const [pending, start] = useTransition();
  const total = QUALITY_ITEMS.length;
  const count = QUALITY_ITEMS.filter((i) => checked.includes(i.key)).length;
  const complete = count === total;

  function toggle(key: string, next: boolean) {
    setChecked((prev) => (next ? [...prev, key] : prev.filter((k) => k !== key)));
    start(async () => {
      const res = await toggleChecklist(orderId, key, next);
      if (!res.ok) {
        toast.error(res.error || "Не сохранилось");
        setChecked((prev) => (next ? prev.filter((k) => k !== key) : [...prev, key]));
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
        {complete ? (
          <BadgeCheck className="size-3.5 text-success" />
        ) : (
          <CircleAlert className="size-3.5 text-warning" />
        )}
        Отмечено {count} из {total}
        {!complete ? <span className="text-muted-soft">· без чек-листа наряд не закрыть</span> : null}
      </div>

      <div className="grid gap-1.5 sm:grid-cols-2">
        {QUALITY_ITEMS.map((item) => {
          const on = checked.includes(item.key);
          return (
            <label
              key={item.key}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[12.5px] transition",
                on ? "border-success/30 bg-success-soft/40" : "border-line hover:bg-surface-hover",
                canEdit ? "cursor-pointer" : "cursor-default opacity-80"
              )}
            >
              <input
                type="checkbox"
                checked={on}
                disabled={!canEdit || pending}
                onChange={(e) => toggle(item.key, e.target.checked)}
                className="size-4 rounded border-line accent-success-bright"
              />
              {item.label}
            </label>
          );
        })}
      </div>
    </div>
  );
}
