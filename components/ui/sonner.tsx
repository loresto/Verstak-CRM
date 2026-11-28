"use client";

import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      toastOptions={{
        style: {
          borderRadius: "14px",
          border: "1px solid var(--color-line)",
          background: "var(--color-surface)",
          color: "var(--color-ink)",
          fontSize: "13px",
          boxShadow: "var(--elev-pop)",
        },
      }}
    />
  );
}
