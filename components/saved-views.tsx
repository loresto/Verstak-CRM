import Link from "next/link";
import { Bookmark, X } from "lucide-react";
import { addSavedView, deleteSavedView } from "@/app/(app)/saved-views/actions";
import { cn } from "@/lib/utils";

type View = { id: number; name: string; href: string; created_by: number | null };

/**
 * Сохранённые выборки: общие для смены ярлыки на часто нужные фильтры.
 * Работает без JS — формы уходят в server actions.
 */
export function SavedViews({
  views,
  currentHref,
  me,
}: {
  views: View[];
  currentHref: string;
  me: { id: number; role: string };
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2">
      <span className="mr-0.5 flex items-center gap-1 text-[11.5px] text-muted">
        <Bookmark className="size-3.5" /> Выборки:
      </span>
      {views.length === 0 ? (
        <span className="text-[11.5px] text-muted-soft">пока нет — сохраните фильтр справа</span>
      ) : (
        views.map((v) => {
          const active = v.href === currentHref;
          return (
            <span key={v.id} className="inline-flex items-center">
              <Link
                href={v.href}
                className={cn(
                  "inline-flex h-7 items-center rounded-l-lg border border-r-0 px-2.5 text-[11.5px] transition-colors",
                  active
                    ? "border-brand/30 bg-brand-soft font-medium text-brand"
                    : "border-line bg-surface text-muted hover:text-ink"
                )}
              >
                {v.name}
              </Link>
              {me.role === "admin" || v.created_by === me.id ? (
                <form action={deleteSavedView.bind(null, v.id)}>
                  <button
                    type="submit"
                    title={`Удалить выборку «${v.name}»`}
                    className={cn(
                      "grid h-7 w-6 place-items-center rounded-r-lg border text-muted transition hover:text-danger",
                      active ? "border-brand/30 bg-brand-soft" : "border-line bg-surface"
                    )}
                  >
                    <X className="size-3" />
                    <span className="sr-only">Удалить</span>
                  </button>
                </form>
              ) : null}
            </span>
          );
        })
      )}

      <details className="ml-auto">
        <summary className="flex h-7 cursor-pointer list-none items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-[11.5px] text-muted transition hover:text-ink">
          <Bookmark className="size-3.5" /> Сохранить фильтр
        </summary>
        <form action={addSavedView} className="mt-2 flex items-center gap-1.5">
          <input type="hidden" name="href" value={currentHref} />
          <input
            name="name"
            required
            maxLength={60}
            placeholder="Название выборки"
            className="h-8 w-[180px] rounded-lg border border-line bg-surface px-2 text-[12px] outline-none focus:border-brand"
          />
          <button
            type="submit"
            className="h-8 rounded-lg bg-brand px-2.5 text-[12px] font-medium text-white"
          >
            Сохранить
          </button>
        </form>
      </details>
    </div>
  );
}
