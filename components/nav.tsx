"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarDays,
  ClipboardList,
  ListChecks,
  Users,
  Wrench,
  FileText,
  Sparkles,
  Bot,
  Settings,
  LogOut,
  Wallet,
  TrendingUp,
  Activity,
  Banknote,
  ServerCog,
  Send,
  History,
  Sun,
  Gauge,
  BarChart3,
  AlertCircle,
  CalendarOff,
  StickyNote,
  LayoutGrid,
  User,
  X,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { ROLES } from "@/lib/constants";
import type { SessionUser } from "@/lib/auth";
import { logoutAction } from "@/app/(app)/actions";

type NavItem = {
  href: string;
  label: string;
  /** Короткая подпись для нижнего меню — длинные названия не влезают в узкое окно. */
  shortLabel?: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
  /** Раздел доступен и приёмщику, хотя настройки и деньги владельца — нет. */
  managerOk?: boolean;
  masterLabel?: string;
};

const items: NavItem[] = [
  { href: "/", label: "Обзор", icon: LayoutDashboard, adminOnly: true },
  { href: "/me", label: "Кабинет", masterLabel: "Мой кабинет", icon: User },
  { href: "/bookings", label: "Записи", icon: CalendarDays },
  { href: "/schedule", label: "График", icon: CalendarOff, adminOnly: true, managerOk: true },
  { href: "/analytics", label: "Аналитика", icon: BarChart3, adminOnly: true, managerOk: true },
  { href: "/orders", label: "Заказ-наряды", shortLabel: "Наряды", icon: ClipboardList },
  { href: "/stuck", label: "Требуют внимания", shortLabel: "Внимание", icon: AlertCircle },
  { href: "/work", label: "Выполнение работ", shortLabel: "Работы", icon: ListChecks },
  { href: "/shift", label: "Смена", shortLabel: "Смена", icon: Sun },
  { href: "/notes", label: "Заметки", shortLabel: "Заметки", icon: StickyNote },
  { href: "/clients", label: "Клиенты", icon: Users },
  { href: "/catalog", label: "Работы и запчасти", shortLabel: "Каталог", icon: Wrench },
  { href: "/maintenance", label: "ТО и напоминания", shortLabel: "ТО", icon: Gauge, adminOnly: true, managerOk: true },
  { href: "/load", label: "Загрузка постов", shortLabel: "Загрузка", icon: Activity, adminOnly: true, managerOk: true },
  { href: "/cash", label: "Касса", icon: Banknote, adminOnly: true, managerOk: true },
  { href: "/documents", label: "Документы", icon: FileText },
  { href: "/assistant", label: "ИИ-ассистент", shortLabel: "ИИ", icon: Sparkles, adminOnly: true },
  { href: "/bot", label: "MAX-бот", shortLabel: "Бот", icon: Bot, adminOnly: true },
  { href: "/salary", label: "Зарплата", icon: Wallet, adminOnly: true },
  { href: "/profit", label: "Прибыль", icon: TrendingUp, adminOnly: true },
  { href: "/broadcast", label: "Рассылка", icon: Send, adminOnly: true },
  { href: "/history", label: "История", icon: History, adminOnly: true },
  { href: "/services", label: "Службы", icon: ServerCog, adminOnly: true },
  { href: "/settings", label: "Настройки", icon: Settings, masterLabel: "Мой профиль" },
];

function visibleItems(role: SessionUser["role"]): NavItem[] {
  // Меню строится из прав: приёмщик ведёт записи, наряды, клиентов и кассу,
  // а настройки, зарплата, прибыль и службы остаются у администратора.
  const list = items.filter(
    (i) => !i.adminOnly || role === "admin" || (role === "manager" && i.managerOk)
  );
  if (role === "master") {
    // Мастеру — только свои наряды и записи, без чужих клиентов и прайса.
    const own = new Set(["/me", "/work", "/shift", "/bookings", "/orders", "/notes", "/settings"]);
    const rank = (href: string) => (href === "/me" ? 0 : href === "/work" ? 1 : 2);
    return list.filter((i) => own.has(i.href)).sort((a, b) => rank(a.href) - rank(b.href));
  }
  return list;
}

export function Sidebar({ user, org }: { user: SessionUser; org: string }) {
  const pathname = usePathname();
  const list = visibleItems(user.role);
  const active = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[236px] flex-col border-r border-line bg-surface/80 backdrop-blur lg:flex">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <span className="grid size-9 place-items-center rounded-xl bg-brand text-white shadow-md shadow-brand/25">
          <Wrench className="size-4" />
        </span>
        <div className="leading-tight">
          <p className="text-[14px] font-semibold tracking-tight">Верстак</p>
          <p className="max-w-[140px] truncate text-[11px] text-muted">{org}</p>
        </div>
      </div>

      <nav className="mt-1 flex-1 space-y-0.5 overflow-y-auto px-3 pb-4 scrollbar-thin">
        {list.map(({ href, label, masterLabel, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex h-9 items-center gap-2.5 rounded-lg px-3 text-[13.5px] transition-colors",
              active(href)
                ? "bg-brand-soft font-medium text-brand"
                : "text-muted hover:bg-surface-muted hover:text-ink"
            )}
          >
            <Icon className={cn("size-4", active(href) ? "text-brand" : "text-muted-soft")} />
            {user.role === "master" && masterLabel ? masterLabel : label}
          </Link>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
          <Avatar name={user.name} size={32} />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[12.5px] font-medium">{user.name}</p>
            <p className="text-[11px] text-muted">{ROLES[user.role] || user.role}</p>
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              title="Выйти"
              className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-ink"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}

const DRAWER_GROUPS = [
  { label: "Работа", hrefs: ["/stuck"] },
  { label: "Деньги", hrefs: ["/cash", "/salary", "/profit", "/analytics", "/documents"] },
  { label: "Клиенты", hrefs: ["/clients", "/maintenance", "/broadcast"] },
  { label: "Бот и ИИ", hrefs: ["/bot", "/assistant"] },
  { label: "Система", hrefs: ["/catalog", "/load", "/schedule", "/history", "/services", "/settings"] },
];

const MOBILE_ORDER: Record<SessionUser["role"], string[]> = {
  // Мастеру в первую очередь нужны отметки работ и смена, админу — записи и клиенты.
  master: ["/work", "/shift", "/me", "/bookings", "/orders"],
  manager: ["/bookings", "/orders", "/clients", "/cash", "/documents"],
  admin: ["/", "/bookings", "/orders", "/work", "/clients"],
};

export type NavCounts = { bookingsToday: number; ordersInProgress: number };

/** Бейджи на вкладках нижнего меню: записи на сегодня и наряды в работе. */
function badgeFor(href: string, counts: NavCounts) {
  if (href === "/bookings") return counts.bookingsToday;
  if (href === "/orders") return counts.ordersInProgress;
  return 0;
}

function badgeTitle(href: string) {
  return href === "/bookings" ? "Записи на сегодня" : "Наряды в работе";
}

export function MobileNav({ user, counts }: { user: SessionUser; counts: NavCounts }) {
  const pathname = usePathname();
  const list = visibleItems(user.role);
  const byHref = new Map(list.map((i) => [i.href, i]));
  const main = MOBILE_ORDER[user.role]
    .map((href) => byHref.get(href))
    .filter((i): i is NavItem => Boolean(i));
  const shown = new Set(main.map((i) => i.href));
  // Все остальные разделы (каталог, документы, бот, зарплата …) — в шторке «Ещё».
  const rest = list.filter((i) => !shown.has(i.href));
  const [open, setOpen] = React.useState(false);
  // Закрытие анимируем: сначала проигрываем выход, потом убираем шторку из DOM.
  const [closing, setClosing] = React.useState(false);
  const closeTimer = React.useRef<number | null>(null);
  const [live, setLive] = React.useState<NavCounts>(counts);

  const close = React.useCallback(() => {
    setClosing(true);
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 160);
  }, []);

  React.useEffect(() => {
    setOpen(false);
    setClosing(false);
  }, [pathname]);

  React.useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  }, []);

  // Если layout всё же перерисовался (router.refresh после действия) — берём свежие props.
  React.useEffect(() => {
    setLive((prev) =>
      prev.bookingsToday === counts.bookingsToday && prev.ordersInProgress === counts.ordersInProgress
        ? prev
        : counts
    );
  }, [counts.bookingsToday, counts.ordersInProgress]);

  // Счётчики обновляем при переходах, возврате во вкладку и раз в минуту:
  // layout при клиентской навигации не перерисовывается, поэтому props могут быть старыми.
  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/nav/counts", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as NavCounts;
        if (alive) setLive(data);
      } catch {
        // сеть недоступна — остаются последние известные значения
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    void load();
    const timer = window.setInterval(load, 60_000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [pathname]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const isOn = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
  const restActive = rest.some((i) => isOn(i.href));
  // Шторка «Ещё» — по смыслу, а не одним полотном из 15 плиток.
  const known = new Set(DRAWER_GROUPS.flatMap((g) => g.hrefs));
  const grouped = [
    ...DRAWER_GROUPS.map((g) => ({ label: g.label, items: rest.filter((i) => g.hrefs.includes(i.href)) })),
    { label: "Прочее", items: rest.filter((i) => !known.has(i.href)) },
  ].filter((g) => g.items.length > 0);

  return (
    <>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Разделы">
          <button
            type="button"
            aria-label="Закрыть меню"
            onClick={close}
            className={
              "absolute inset-0 bg-ink/25 backdrop-blur-[2px] " +
              (closing ? "anim-fade-out" : "anim-fade-in")
            }
          />
          <div
            className={
              "absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-line bg-surface pb-[calc(env(safe-area-inset-bottom)+12px)] shadow-2xl scrollbar-thin " +
              (closing ? "anim-sheet-out" : "anim-sheet-in")
            }
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-3 backdrop-blur">
              <p className="text-[13px] font-semibold tracking-tight">Все разделы</p>
              <button
                type="button"
                onClick={close}
                className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-ink"
              >
                <X className="size-4" />
                <span className="sr-only">Закрыть</span>
              </button>
            </div>
            <div className="px-2 pb-1">
              {grouped.map((g) => (
                <div key={g.label} className="mb-2 last:mb-0">
                  <p className="px-1 pb-1 pt-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-soft">
                    {g.label}
                  </p>
                  <div className="grid grid-cols-2 gap-1">
                    {g.items.map(({ href, label, masterLabel, icon: Icon }) => {
                      const on = isOn(href);
                      return (
                        <Link
                          key={href}
                          href={href}
                          onClick={close}
                          className={cn(
                            "flex h-10 min-w-0 items-center gap-2 rounded-lg border px-2.5 text-[12.5px] transition",
                            on
                              ? "border-brand/25 bg-brand-soft font-medium text-brand"
                              : "border-line/70 text-ink hover:bg-surface-muted"
                          )}
                        >
                          <Icon className={cn("size-4 shrink-0", on ? "text-brand" : "text-muted-soft")} />
                          <span className="truncate">{user.role === "master" && masterLabel ? masterLabel : label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <form action={logoutAction} className="px-2 pb-1">
              <button
                type="submit"
                className="flex w-full items-center gap-2 rounded-xl px-3 py-3 text-[13px] text-muted transition hover:bg-surface-muted hover:text-ink"
              >
                <LogOut className="size-4" /> Выйти
                <ChevronRight className="ml-auto size-4 opacity-50" />
              </button>
            </form>
          </div>
        </div>
      ) : null}

      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {main.map(({ href, label, shortLabel, icon: Icon }) => {
          const on = isOn(href);
          const count = badgeFor(href, live);
          return (
            <Link
              key={href}
              href={href}
              aria-label={count > 0 ? `${badgeTitle(href)}: ${count}` : undefined}
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center gap-1 px-0.5 py-2",
                on ? "text-brand" : "text-muted"
              )}
            >
              <span className="relative">
                <Icon className="size-[18px] shrink-0" />
                {count > 0 ? (
                  <span
                    aria-hidden
                    className="absolute -right-2.5 -top-1.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-brand px-1 text-[9.5px] font-semibold leading-none text-white ring-2 ring-surface tabular-nums"
                  >
                    {count > 99 ? "99+" : count}
                  </span>
                ) : null}
              </span>
              <span className="w-full truncate text-center text-[10.5px] leading-tight">
                {shortLabel || label}
              </span>
            </Link>
          );
        })}
        {rest.length > 0 ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={open}
            className={cn(
              "flex min-w-0 flex-1 flex-col items-center gap-1 px-0.5 py-2",
              open || restActive ? "text-brand" : "text-muted"
            )}
          >
            <LayoutGrid className="size-[18px] shrink-0" />
            <span className="w-full truncate text-center text-[10.5px] leading-tight">Ещё</span>
          </button>
        ) : null}
      </nav>
    </>
  );
}
