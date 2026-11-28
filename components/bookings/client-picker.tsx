"use client";

import { useMemo, useState } from "react";
import { Search, UserRound, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { fmtPhone, digits } from "@/lib/utils";

export type PickerClient = {
  id: number;
  name: string;
  phone: string;
  cars: { id: number; plate: string; make: string | null; model: string | null }[];
};

/** Поиск клиента по имени, телефону или госномеру — без прокрутки длинного списка. */
export function ClientPicker({
  clients,
  value,
  onChange,
}: {
  clients: PickerClient[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const selected = clients.find((c) => String(c.id) === value) ?? null;

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const qd = digits(q);
    return clients
      .filter((c) => {
        if (c.name.toLowerCase().includes(q)) return true;
        if (digits(c.phone).includes(qd) && qd.length >= 3) return true;
        return c.cars.some((car) => car.plate.toLowerCase().replace(/\s+/g, "").includes(q.replace(/\s+/g, "")));
      })
      .slice(0, 8);
  }, [clients, query]);

  return (
    <div>
      <input type="hidden" name="client_id" value={value} />
      {selected ? (
        <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-hover px-3 py-2">
          <UserRound className="size-4 shrink-0 text-muted" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{selected.name}</p>
            <p className="truncate text-[11px] text-muted">
              {fmtPhone(selected.phone)}
              {selected.cars.length
                ? ` · ${selected.cars.map((c) => c.plate).filter(Boolean).join(", ")}`
                : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onChange("");
              setQuery("");
            }}
            className="grid size-7 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-ink"
            title="Выбрать другого клиента"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Телефон, имя или госномер"
              className="pl-9"
              autoComplete="off"
            />
          </div>
          {query.trim() ? (
            <div className="mt-1.5 max-h-52 overflow-y-auto rounded-xl border border-line bg-surface scrollbar-thin">
              {matches.length === 0 ? (
                <p className="px-3 py-2.5 text-[12px] text-muted">
                  Не нашли. Проверьте номер или добавьте клиента в разделе «Клиенты».
                </p>
              ) : (
                matches.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onChange(String(c.id));
                      setQuery("");
                    }}
                    className="flex w-full items-center justify-between gap-2 border-b border-line/60 px-3 py-2 text-left last:border-0 hover:bg-brand-soft/40"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-medium">{c.name}</span>
                      <span className="block truncate text-[11px] text-muted">{fmtPhone(c.phone)}</span>
                    </span>
                    {c.cars.length ? (
                      <span className="shrink-0 font-mono text-[10.5px] text-muted">
                        {c.cars.map((car) => car.plate).filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                  </button>
                ))
              )}
            </div>
          ) : (
            <p className="mt-1 text-[11px] text-muted">
              Начните вводить — найдём по имени, телефону или номеру машины.
            </p>
          )}
        </>
      )}
    </div>
  );
}
