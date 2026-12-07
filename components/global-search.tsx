"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, User, ClipboardList, Wrench, CornerDownLeft } from "lucide-react";
import type { SearchHit } from "@/lib/search";
import { cn } from "@/lib/utils";

const LABELS: Record<SearchHit["type"], string> = {
  client: "Клиенты",
  order: "Заказ-наряды",
  service: "Работы и запчасти",
};

const ICONS: Record<SearchHit["type"], typeof User> = {
  client: User,
  order: ClipboardList,
  service: Wrench,
};

/** Палитра поиска: Ctrl+K из любого экрана, стрелки и Enter. */
export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    setQ("");
    setHits([]);
    setActive(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prev;
    };
  }, [open]);

  React.useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      setHits([]);
      setBusy(false);
      return;
    }
    const controller = new AbortController();
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(text)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { hits: SearchHit[] };
        setHits(data.hits);
        setActive(0);
      } catch {
        // отмена запроса при новом вводе — не ошибка
      } finally {
        setBusy(false);
      }
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [q]);

  function go(hit: SearchHit | undefined) {
    if (!hit) return;
    setOpen(false);
    router.push(hit.href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") return setOpen(false);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(hits.length - 1, i + 1));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    }
    if (e.key === "Enter") {
      e.preventDefault();
      go(hits[active]);
    }
  }

  let lastType: SearchHit["type"] | null = null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-8 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-[12px] text-muted transition hover:text-ink"
        aria-label="Поиск по CRM"
      >
        <Search className="size-3.5" />
        <span className="hidden sm:inline">Поиск</span>
        <kbd className="hidden rounded border border-line bg-surface-hover px-1 font-mono text-[10px] text-muted-soft sm:inline">
          Ctrl K
        </kbd>
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[10vh]">
          <button
            type="button"
            aria-label="Закрыть поиск"
            className="absolute inset-0 bg-ink/25 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Поиск"
            className="relative w-full max-w-[560px] overflow-hidden rounded-xl2 border border-line bg-surface shadow-2xl"
            onKeyDown={onKeyDown}
          >
            <div className="flex items-center gap-2 border-b border-line px-3">
              <Search className="size-4 shrink-0 text-muted" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Клиент, телефон, госномер, VIN, номер наряда, работа"
                className="h-12 w-full bg-transparent text-[14px] outline-none placeholder:text-muted-soft"
                aria-label="Строка поиска"
              />
              <kbd className="hidden rounded border border-line bg-surface-hover px-1.5 py-0.5 font-mono text-[10px] text-muted-soft sm:block">
                Esc
              </kbd>
            </div>

            <div className="max-h-[60vh] overflow-y-auto">
              {q.trim().length < 2 ? (
                <p className="px-4 py-6 text-[12.5px] text-muted">
                  Начните вводить: имя клиента, телефон, госномер, VIN или номер наряда.
                </p>
              ) : busy && hits.length === 0 ? (
                <p className="px-4 py-6 text-[12.5px] text-muted">Ищем…</p>
              ) : hits.length === 0 ? (
                <p className="px-4 py-6 text-[12.5px] text-muted">Ничего не нашли. Попробуйте короче.</p>
              ) : (
                <ul className="py-1.5">
                  {hits.map((hit, i) => {
                    const Icon = ICONS[hit.type];
                    const group = lastType !== hit.type ? LABELS[hit.type] : null;
                    lastType = hit.type;
                    return (
                      <li key={`${hit.type}-${hit.id}`}>
                        {group ? (
                          <p className="px-4 pb-1 pt-2 text-[10.5px] font-medium uppercase tracking-wide text-muted-soft">
                            {group}
                          </p>
                        ) : null}
                        <button
                          type="button"
                          onMouseEnter={() => setActive(i)}
                          onClick={() => go(hit)}
                          className={cn(
                            "flex w-full items-center gap-2.5 px-4 py-2 text-left transition-colors",
                            i === active ? "bg-brand-soft/70" : "hover:bg-surface-hover"
                          )}
                        >
                          <Icon className="size-4 shrink-0 text-muted" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium">{hit.title}</span>
                            {hit.subtitle ? (
                              <span className="block truncate text-[11px] text-muted">{hit.subtitle}</span>
                            ) : null}
                          </span>
                          {i === active ? <CornerDownLeft className="size-3.5 shrink-0 text-muted" /> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
