"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { addOrderItem, updateOrderItem, removeOrderItem } from "@/app/(app)/orders/actions";
import { toggleWorkItem } from "@/app/(app)/work/actions";
import type { OrderItemRow } from "@/lib/types";
import { cn, money } from "@/lib/utils";
import { groupServices } from "@/lib/catalog";

export function OrderItems({
  orderId,
  items,
  services,
  parts,
  subtotal,
  discount,
  total,
  paid,
  suggestions,
}: {
  orderId: number;
  items: OrderItemRow[];
  services: { id: number; name: string; price: number; category: string; subcategory: string }[];
  parts: { id: number; name: string; price: number; cost: number }[];
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  /** Чего обычно делают на такой машине — из прошлых нарядов. */
  suggestions?: { name: string; price: number; uses: number }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<"service" | "part">("service");

  function add(value: string) {
    if (!value) return;
    const id = Number(value);
    const base =
      tab === "service"
        ? services.find((s) => s.id === id)
        : parts.find((p) => p.id === id);
    if (!base) return;
    start(async () => {
      const res = await addOrderItem(orderId, {
        kind: tab,
        refId: base.id,
        name: base.name,
        qty: 1,
        price: base.price,
        cost: tab === "part" ? (base as { cost: number }).cost : 0,
      });
      if (!res.ok) { toast.error(res.error || "Не добавилось"); return; }
      router.refresh();
    });
  }

  function addSuggestion(s: { name: string; price: number }) {
    start(async () => {
      const res = await addOrderItem(orderId, {
        kind: "service",
        refId: null,
        name: s.name,
        qty: 1,
        price: s.price,
      });
      if (!res.ok) {
        toast.error(res.error || "Не добавилось");
        return;
      }
      router.refresh();
    });
  }

  function toggleDone(item: OrderItemRow) {
    start(async () => {
      const res = await toggleWorkItem(item.id);
      if (!res.ok) {
        toast.error(res.error || "Не получилось изменить отметку");
        return;
      }
      router.refresh();
    });
  }

  function saveQty(item: OrderItemRow, qty: number) {
    if (qty === item.qty) return;
    start(async () => {
      await updateOrderItem(orderId, item.id, { qty });
      router.refresh();
    });
  }

  function savePrice(item: OrderItemRow, price: number) {
    if (price === item.price) return;
    start(async () => {
      await updateOrderItem(orderId, item.id, { price });
      router.refresh();
    });
  }

  const doneCount = items.filter((i) => i.done).length;
  const progress = items.length ? Math.round((doneCount / items.length) * 100) : 0;

  return (
    <div>
      <div className="border-b border-line px-4 py-3">
        <div className="mb-1 flex items-center justify-between text-[11.5px] text-muted">
          <span>
            Выполнено мастером: <span className="font-medium text-ink">{doneCount} из {items.length}</span>
          </span>
          <span className="font-medium text-ink">{progress}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunken">
          <div
            className={`h-full rounded-full transition-all ${progress === 100 ? "bg-success-bright" : "bg-brand"}`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
        <div className="flex rounded-lg border border-line p-0.5">
          <button
            type="button"
            onClick={() => setTab("service")}
            className={`rounded-md px-2.5 py-1 text-[12px] ${tab === "service" ? "bg-brand-soft font-medium text-brand" : "text-muted"}`}
          >
            Работа
          </button>
          <button
            type="button"
            onClick={() => setTab("part")}
            className={`rounded-md px-2.5 py-1 text-[12px] ${tab === "part" ? "bg-brand-soft font-medium text-brand" : "text-muted"}`}
          >
            Запчасть
          </button>
        </div>
        <Select
          className="h-8 w-[260px] text-[12.5px]"
          value=""
          disabled={pending}
          onChange={(e) => {
            add(e.target.value);
            e.currentTarget.value = "";
          }}
        >
          <option value="">+ Добавить {tab === "service" ? "работу" : "запчасть"}</option>
          {tab === "service"
            ? groupServices(services).map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.items.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} — {x.price.toLocaleString("ru-RU")} ₽
                    </option>
                  ))}
                </optgroup>
              ))
            : parts.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} — {x.price.toLocaleString("ru-RU")} ₽
                </option>
              ))}
        </Select>
      </div>

      {suggestions && suggestions.length ? (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-surface-hover/60 px-4 py-2.5">
          <span className="mr-0.5 text-[11.5px] text-muted">Часто делают:</span>
          {suggestions.map((s) => (
            <button
              key={s.name}
              type="button"
              disabled={pending}
              onClick={() => addSuggestion(s)}
              title={`Добавить из истории · ${s.uses} раз`}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 text-[11.5px] text-muted transition hover:border-brand/40 hover:text-brand"
            >
              <span className="max-w-[190px] truncate">{s.name}</span>
              <span className="tabular-nums text-muted-soft">{s.price.toLocaleString("ru-RU")} ₽</span>
            </button>
          ))}
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="p-5 text-[12.5px] text-muted">Позиций нет — добавьте работу или запчасть.</p>
      ) : (
        <div className="divide-y divide-line">
          {items.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
              <button
                type="button"
                disabled={pending}
                onClick={() => toggleDone(i)}
                aria-pressed={Boolean(i.done)}
                aria-label={i.done ? "Снять отметку «выполнено»" : "Отметить как выполненное"}
                title={i.done ? "Выполнено — нажмите, чтобы снять" : "Отметить выполненным"}
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-md border transition-colors",
                  i.done
                    ? "border-success-bright bg-success-bright text-white"
                    : "border-muted-soft bg-surface text-transparent hover:border-brand/50 hover:text-muted-soft"
                )}
              >
                <Check className="size-3.5" strokeWidth={3} />
              </button>
              <span className={`min-w-[140px] flex-1 text-[13px] ${i.done ? "text-muted" : ""}`}>
                <span className="mr-1.5 text-[10px] uppercase text-muted">
                  {i.kind === "part" ? "запч." : "раб."}
                </span>
                <span className={i.done ? "line-through" : ""}>{i.name}</span>
              </span>
              <Input
                type="number"
                min={0.01}
                step={0.5}
                defaultValue={i.qty}
                onBlur={(e) => saveQty(i, Number(e.target.value) || 1)}
                className="h-8 w-16 text-right"
                aria-label="Количество"
              />
              <Input
                type="number"
                min={0}
                step={10}
                defaultValue={i.price}
                onBlur={(e) => savePrice(i, Number(e.target.value) || 0)}
                className="h-8 w-24 text-right"
                aria-label="Цена"
              />
              <span className="w-24 text-right text-[13px] font-medium tabular-nums">
                {money(i.qty * i.price)}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="text-muted hover:text-danger"
                onClick={() =>
                  start(async () => {
                    const res = await removeOrderItem(orderId, i.id);
                    if (!res.ok) { toast.error("Не удалилось"); return; }
                    router.refresh();
                  })
                }
                aria-label="Удалить позицию"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1.5 border-t border-line bg-surface-hover px-4 py-3 text-[13px]">
        <div className="flex justify-between text-muted">
          <span>Сумма позиций</span>
          <span className="tabular-nums">{money(subtotal)}</span>
        </div>
        {discount > 0 ? (
          <div className="flex justify-between text-muted">
            <span>Скидка</span>
            <span className="tabular-nums">−{money(discount)}</span>
          </div>
        ) : null}
        <div className="flex justify-between text-[15px] font-semibold">
          <span>Итого</span>
          <span className="tabular-nums">{money(total)}</span>
        </div>
        <div className="flex justify-between text-[12.5px]">
          <span className="text-muted">Оплачено</span>
          <span className={total - paid > 0 ? "font-medium text-danger" : "font-medium text-success"}>
            {money(paid)}
          </span>
        </div>
        {total - paid > 0 ? (
          <div className="flex justify-between text-[12.5px]">
            <span className="text-muted">К оплате</span>
            <span className="font-medium text-danger">{money(total - paid)}</span>
          </div>
        ) : null}
      </div>

    </div>
  );
}
