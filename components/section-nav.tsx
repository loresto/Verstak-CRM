"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type SectionItem = { id: string; label: string };

/**
 * Липкое меню разделов внутри карточки (наряд, клиент): якоря + подсветка
 * текущего блока. На телефоне прокручивается по горизонтали без обрезки.
 */
export function SectionNav({ items, className }: { items: SectionItem[]; className?: string }) {
  const [active, setActive] = React.useState(items[0]?.id ?? "");

  React.useEffect(() => {
    const nodes = items
      .map((i) => document.getElementById(i.id))
      .filter((n): n is HTMLElement => Boolean(n));
    if (nodes.length === 0) return;

    // Верхняя граница блока: шапка (64 px) + само меню (~44 px).
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-116px 0px -55% 0px", threshold: 0 }
    );
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [items]);

  const onClick = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    setActive(id);
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
  };

  return (
    <nav
      aria-label="Разделы карточки"
      className={cn(
        "sticky top-16 z-10 -mx-4 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6",
        className
      )}
    >
      <div className="scrollbar-thin flex gap-1.5 overflow-x-auto">
        {items.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            onClick={(e) => onClick(e, s.id)}
            aria-current={active === s.id ? "true" : undefined}
            className={cn(
              "inline-flex h-8 shrink-0 items-center rounded-lg border px-3 text-[12.5px] transition-colors",
              active === s.id
                ? "border-brand/30 bg-brand-soft font-medium text-brand"
                : "border-line bg-surface text-muted hover:bg-surface-hover hover:text-ink"
            )}
          >
            {s.label}
          </a>
        ))}
      </div>
    </nav>
  );
}