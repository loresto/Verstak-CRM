import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { systemHealth } from "@/lib/health";
import { cn } from "@/lib/utils";

/**
 * Компактный индикатор фоновых процессов в шапке: показываем только проблемы,
 * чтобы не занимать место на телефоне. Подробности — на странице «Бот» и «Сервис».
 */
export function SystemStatus() {
  const health = systemHealth();
  const issues = health.issues;

  if (!issues.length) {
    return (
      <span
        title="Бот и печать на связи"
        className="hidden items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[11.5px] text-muted md:inline-flex"
      >
        <CheckCircle2 className="size-3.5 text-success" /> Системы в норме
      </span>
    );
  }

  const worst = issues.some((i) => i.level === "error") ? "error" : "warn";
  const first = issues[0];

  return (
    <Link
      href={first.key === "bot" ? "/bot" : "/services"}
      title={issues.map((i) => i.text).join("\n")}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition",
        worst === "error"
          ? "border-danger/30 bg-danger-soft text-danger hover:border-danger/50"
          : "border-warning/30 bg-warning-soft text-warning hover:border-warning/50"
      )}
    >
      <AlertTriangle className="size-3.5" />
      <span className="max-w-[150px] truncate">{first.text}</span>
      {issues.length > 1 ? <span className="text-[10.5px] opacity-70">+{issues.length - 1}</span> : null}
    </Link>
  );
}
