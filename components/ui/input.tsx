import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Поле ввода. Одно поведение для input/textarea/select:
 * hover — усиленная граница, focus — общий focus-ring,
 * disabled — серая заливка и курсор not-allowed,
 * ошибка (aria-invalid) — красная граница и красный фокус-ринг.
 */
const base = [
  "w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink",
  "placeholder:text-muted-soft",
  "outline-none transition-[color,background-color,border-color] duration-150",
  "hover:border-line-strong focus-ring",
  "disabled:cursor-not-allowed disabled:bg-surface-disabled disabled:text-muted-soft",
  "aria-invalid:border-danger aria-invalid:hover:border-danger",
].join(" ");

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(base, "h-10", className)} {...props} />;
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(base, "min-h-20 py-2.5 leading-relaxed", className)} {...props} />;
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(base, "h-10 appearance-none pr-8", className)} {...props}>
      {children}
    </select>
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn("mb-1.5 block text-[12px] font-medium tracking-wide text-muted", className)}
      {...props}
    />
  );
}

/** Текст ошибки под полем: один вид на все формы. */
export function FieldError({
  children,
  className,
  id,
}: {
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <p
      id={id}
      role="alert"
      className={cn("mt-1.5 text-[11.5px] font-medium text-danger", className)}
    >
      {children}
    </p>
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label?: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {label ? <Label htmlFor={htmlFor}>{label}</Label> : null}
      {children}
      {error ? (
        <FieldError>{error}</FieldError>
      ) : hint ? (
        <p className="mt-1 text-[11px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
