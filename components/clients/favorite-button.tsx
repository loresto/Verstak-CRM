"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Star } from "lucide-react";
import { toggleClientFavorite } from "@/app/(app)/clients/actions";
import { cn } from "@/lib/utils";

/**
 * Звёздочка «в избранном». Избранные клиенты поднимаются наверх списка —
 * удобно для постоянников и VIP.
 */
export function FavoriteButton({
  id,
  favorite,
  withLabel,
  className,
}: {
  id: number;
  favorite: boolean;
  withLabel?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function toggle() {
    start(async () => {
      const res = await toggleClientFavorite(id);
      if (!res.ok) {
        toast.error(res.error || "Не получилось");
        return;
      }
      toast.success(favorite ? "Убрали из избранного" : "Клиент в избранном");
      router.refresh();
    });
  }

  if (withLabel) {
    return (
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-pressed={favorite}
        title={favorite ? "Убрать из избранного" : "Добавить в избранное"}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-[13px] transition disabled:opacity-50",
          favorite
            ? "border-warning-line bg-warning-soft text-warning"
            : "border-line bg-surface text-muted hover:text-ink",
          className
        )}
      >
        <Star className={cn("size-3.5", favorite && "fill-warning-bright text-warning-bright")} />
        {favorite ? "В избранном" : "В избранное"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={favorite}
      aria-label={favorite ? "Убрать из избранного" : "Добавить в избранное"}
      title={favorite ? "Убрать из избранного" : "Добавить в избранное"}
      className={cn(
        "grid size-8 place-items-center rounded-lg transition disabled:opacity-50",
        favorite ? "text-warning-bright hover:bg-warning-soft" : "text-muted-soft hover:bg-surface-muted hover:text-warning-bright",
        className
      )}
    >
      <Star className={cn("size-4", favorite && "fill-warning-bright")} />
    </button>
  );
}
