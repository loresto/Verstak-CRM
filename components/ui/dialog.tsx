"use client";

import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  className,
  children,
  title,
  description,
  wide,
}: {
  className?: string;
  children: React.ReactNode;
  title: string;
  description?: string;
  wide?: boolean;
}) {
  return (
    <D.Portal>
      <D.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/25 backdrop-blur-[2px]" />
      <D.Content
        className={cn(
          "dialog-panel fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-2xl scrollbar-thin",
          wide ? "max-w-3xl" : "max-w-lg",
          className
        )}
      >
        <div className="mb-5 pr-8">
          <D.Title className="text-lg font-semibold tracking-[-0.02em]">{title}</D.Title>
          {description ? (
            <D.Description className="mt-1 text-[13px] text-muted">{description}</D.Description>
          ) : null}
        </div>
        {children}
        <D.Close className="focus-ring absolute right-4 top-4 grid size-8 place-items-center rounded-lg text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-ink">
          <X className="size-4" />
          <span className="sr-only">Закрыть</span>
        </D.Close>
      </D.Content>
    </D.Portal>
  );
}
