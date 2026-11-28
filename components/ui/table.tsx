import * as React from "react";
import { cn } from "@/lib/utils";

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto scrollbar-thin">
      <table className={cn("w-full caption-bottom text-sm", className)} {...props} />
    </div>
  );
}

export function THead({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("[&_th]:h-10 [&_th]:px-4 [&_th]:text-left [&_th]:text-[12px] [&_th]:font-medium [&_th]:text-muted", className)} {...props} />;
}

export function TBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody
      className={cn(
        "[&_td]:px-4 [&_td]:py-3 [&_tr]:border-t [&_tr]:border-line [&_tr]:transition-colors [&_tr:hover]:bg-surface-hover",
        className
      )}
      {...props}
    />
  );
}

export function Row({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn(className)} {...props} />;
}
