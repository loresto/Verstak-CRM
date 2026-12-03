"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Boxes, History, PackagePlus } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { inventoryPartStock, partHistory, receivePartStock } from "@/app/(app)/catalog/actions";
import type { StockMove } from "@/lib/stock";

const MOVE_LABELS: Record<string, string> = {
  in: "Приход",
  out: "Списание",
  return: "Возврат",
  inventory: "Инвентаризация",
  adjust: "Правка",
};

type Part = {
  id: number;
  name: string;
  stock: number;
  minQty: number;
  supplier: string | null;
};

/** Склад по запчасти: принять поставку, сверить остаток, посмотреть движения. */
export function PartStockDialog({ part }: { part: Part }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moves, setMoves] = useState<StockMove[]>([]);
  const [loading, setLoading] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    partHistory(part.id)
      .then(setMoves)
      .catch(() => setMoves([]))
      .finally(() => setLoading(false));
  }, [open, part.id]);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" title="Приход, инвентаризация и движения">
          <Boxes className="size-3.5" />
          Склад
        </Button>
      </DialogTrigger>
      <DialogContent
        title={`Склад: ${part.name}`}
        description={`Сейчас на складе ${part.stock}. Минимум ${part.minQty || "не задан"}.`}
      >
        <div className="space-y-5">
          <form
            action={(fd) => {
              setError(null);
              start(async () => {
                const res = await receivePartStock(part.id, fd);
                if (!res.ok) return setError(res.error || "Не получилось");
                toast.success("Поставка принята");
                setOpen(false);
                router.refresh();
              });
            }}
            className="space-y-3 rounded-xl border border-line p-3"
          >
            <p className="flex items-center gap-1.5 text-[12.5px] font-medium">
              <PackagePlus className="size-3.5 text-muted" /> Принять поставку
            </p>
            <div className="grid gap-3 grid-cols-2">
              <Field label="Количество">
                <Input name="qty" type="number" min={1} step={1} required placeholder="10" />
              </Field>
              <Field label="Цена закупки, ₽">
                <Input name="cost" type="number" min={0} step={10} placeholder="не менять" />
              </Field>
            </div>
            <Field label="Поставщик" hint="Если изменился — сохранится в карточке">
              <Input name="supplier" defaultValue={part.supplier ?? ""} placeholder="АвтоДеталь" />
            </Field>
            <Field label="Комментарий" hint="Например, номер накладной">
              <Input name="note" placeholder="Накладная № 12 от 03.12" />
            </Field>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Принимаем…" : "Принять на склад"}
            </Button>
          </form>

          <form
            action={(fd) => {
              setError(null);
              start(async () => {
                const res = await inventoryPartStock(part.id, fd);
                if (!res.ok) return setError(res.error || "Не получилось");
                toast.success("Остаток сверен, расхождение в журнале");
                setOpen(false);
                router.refresh();
              });
            }}
            className="space-y-3 rounded-xl border border-line p-3"
          >
            <p className="flex items-center gap-1.5 text-[12.5px] font-medium">
              <History className="size-3.5 text-muted" /> Инвентаризация
            </p>
            <div className="grid gap-3 grid-cols-2">
              <Field label="Фактически на полке">
                <Input name="fact" type="number" min={0} step="any" required defaultValue={part.stock} />
              </Field>
              <Field label="Комментарий">
                <Input name="note" placeholder="Пересчёт, смена" />
              </Field>
            </div>
            <Button type="submit" size="sm" variant="secondary" disabled={pending}>
              Сверить остаток
            </Button>
          </form>

          {error ? <p role="alert" className="form-error">{error}</p> : null}

          <div>
            <p className="mb-2 text-[12.5px] font-medium">Последние движения</p>
            {loading ? (
              <p className="text-[12px] text-muted">Загружаем…</p>
            ) : moves.length === 0 ? (
              <p className="text-[12px] text-muted">Движений пока нет.</p>
            ) : (
              <ul className="max-h-56 space-y-1.5 overflow-auto text-[11.5px]">
                {moves.map((m) => (
                  <li key={m.id} className="flex items-start justify-between gap-2 border-b border-line pb-1.5">
                    <div className="min-w-0">
                      <p>
                        <span className="font-medium">{MOVE_LABELS[m.kind] || m.kind}</span>{" "}
                        <span className={m.qty > 0 ? "text-success" : "text-danger"}>
                          {m.qty > 0 ? "+" : ""}
                          {m.qty}
                        </span>
                        <span className="text-muted"> → {m.stock_after}</span>
                      </p>
                      <p className="truncate text-[10.5px] text-muted">
                        {m.order_number ? `Наряд ${m.order_number} · ` : ""}
                        {m.note || m.supplier || "—"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right text-[10.5px] text-muted">
                      <p>{m.created_at.slice(0, 16)}</p>
                      <p>{m.user_name || ""}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {part.stock < 0 ? (
            <p className="rounded-lg bg-danger-soft px-3 py-2 text-[11.5px] text-danger">
              Остаток отрицательный — списано больше, чем было. Примите поставку или проведите
              инвентаризацию.
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Закрыть
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
