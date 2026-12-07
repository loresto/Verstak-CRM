"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDamage, deleteDamage } from "@/app/(app)/orders/actions";
import { cn } from "@/lib/utils";

export type Damage = { id: number; x: number; y: number; kind: string; note: string | null };

const KINDS = [
  { value: "scratch", label: "Царапина", dot: "bg-warning" },
  { value: "dent", label: "Вмятина", dot: "bg-danger" },
  { value: "chip", label: "Скол", dot: "bg-info" },
  { value: "crack", label: "Трещина", dot: "bg-brand" },
  { value: "rust", label: "Коррозия", dot: "bg-muted" },
] as const;

const kindOf = (value: string) => KINDS.find((k) => k.value === value) ?? KINDS[0];

/**
 * Схема повреждений: вид сверху. Нажали на кузов — поставили точку,
 * выбрали тип и подпись. Проценты координат одинаково работают на телефоне и ПК.
 */
export function DamageMap({
  orderId,
  damages,
  canEdit,
}: {
  orderId: number;
  damages: Damage[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const [kind, setKind] = useState<string>("scratch");
  const [note, setNote] = useState("");

  function pick(e: React.MouseEvent<SVGSVGElement>) {
    if (!canEdit) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100));
    setPoint({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  }

  function save() {
    if (!point) return;
    start(async () => {
      const res = await addDamage(orderId, { x: point.x, y: point.y, kind, note });
      if (!res.ok) {
        toast.error(res.error || "Не сохранилось");
        return;
      }
      setPoint(null);
      setNote("");
      router.refresh();
    });
  }

  function remove(id: number) {
    start(async () => {
      const res = await deleteDamage(id);
      if (!res.ok) toast.error(res.error || "Не удалилось");
      else router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start gap-4">
        <div className="relative mx-auto w-[190px] shrink-0 sm:mx-0">
          <svg
            viewBox="0 0 200 380"
            onClick={pick}
            className={cn("w-full", canEdit ? "cursor-crosshair" : "cursor-default")}
            role="img"
            aria-label="Схема автомобиля сверху: нажмите на кузов, чтобы отметить повреждение"
          >
            <rect x="38" y="14" width="124" height="352" rx="46" className="fill-surface-hover stroke-line" strokeWidth="2" />
            <path d="M62 118 Q100 100 138 118 L146 168 L54 168 Z" className="fill-surface stroke-line" strokeWidth="1.5" />
            <rect x="58" y="176" width="84" height="92" rx="14" className="fill-surface stroke-line" strokeWidth="1.5" />
            <path d="M56 276 Q100 292 144 276 L138 330 Q100 344 62 330 Z" className="fill-surface stroke-line" strokeWidth="1.5" />
            <rect x="52" y="52" width="18" height="26" rx="6" className="fill-surface-sunken" />
            <rect x="130" y="52" width="18" height="26" rx="6" className="fill-surface-sunken" />
            <rect x="52" y="310" width="18" height="26" rx="6" className="fill-surface-sunken" />
            <rect x="130" y="310" width="18" height="26" rx="6" className="fill-surface-sunken" />
            <text x="100" y="8" textAnchor="middle" className="fill-muted text-[9px]">перед</text>
            <text x="100" y="376" textAnchor="middle" className="fill-muted text-[9px]">зад</text>
          </svg>

          {damages.map((d) => (
            <span
              key={d.id}
              title={[kindOf(d.kind).label, d.note].filter(Boolean).join(": ")}
              className={cn(
                "pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface",
                kindOf(d.kind).dot
              )}
              style={{ left: `${d.x}%`, top: `${d.y}%` }}
            />
          ))}
          {point ? (
            <span
              className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full bg-brand ring-2 ring-surface"
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
            />
          ) : null}
        </div>

        <div className="min-w-[190px] flex-1 space-y-2">
          {point ? (
            <div className="rounded-xl border border-line p-3">
              <p className="mb-2 text-[12px] text-muted">Что за повреждение в этой точке?</p>
              <div className="flex flex-wrap gap-1.5">
                {KINDS.map((k) => (
                  <button
                    key={k.value}
                    type="button"
                    onClick={() => setKind(k.value)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11.5px]",
                      kind === k.value ? "border-brand/40 bg-brand-soft text-brand" : "border-line text-muted hover:bg-surface-hover"
                    )}
                  >
                    <span className={cn("size-1.5 rounded-full", k.dot)} /> {k.label}
                  </button>
                ))}
              </div>
              <Input
                className="mt-2 h-8 text-[12.5px]"
                placeholder="Подпись: «царапина на двери», необязательно"
                value={note}
                maxLength={200}
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="mt-2 flex gap-2">
                <Button type="button" size="sm" disabled={pending} onClick={save}>
                  Отметить
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setPoint(null)}>
                  Отмена
                </Button>
              </div>
            </div>
          ) : canEdit ? (
            <p className="rounded-xl bg-surface-hover px-3 py-2.5 text-[12px] text-muted">
              Нажмите на кузов, чтобы поставить отметку. Повреждения видит приёмщик и мастер — они
              защищают от спора «это было до вас».
            </p>
          ) : null}

          {damages.length ? (
            <ul className="space-y-1">
              {damages.map((d) => (
                <li key={d.id} className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-[12px]">
                  <span className={cn("size-2 shrink-0 rounded-full", kindOf(d.kind).dot)} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{kindOf(d.kind).label}</span>
                    {d.note ? <span className="text-muted"> — {d.note}</span> : null}
                  </span>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => remove(d.id)}
                      disabled={pending}
                      title="Убрать отметку"
                      className="grid size-7 place-items-center rounded-md text-muted transition hover:bg-surface-muted hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
