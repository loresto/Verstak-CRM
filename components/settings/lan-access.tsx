"use client";

import { useState } from "react";
import { Check, Copy, Smartphone } from "lucide-react";

/** Адреса для телефона: крупно, с копированием в один тап. */
export function LanAddresses({ urls }: { urls: string[] }) {
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
      setTimeout(() => setCopied((v) => (v === url ? null : v)), 1600);
    } catch {
      setCopied(null);
    }
  }

  if (!urls.length) {
    return (
      <p className="rounded-lg bg-warning-soft px-3 py-2 text-[12px] text-warning">
        Не удалось определить адрес компьютера в сети. Проверьте, что он подключён к Wi-Fi или кабелю,
        и обновите страницу.
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {urls.map((url) => (
        <div
          key={url}
          className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-hover px-3 py-2"
        >
          <span className="inline-flex min-w-0 items-center gap-2">
            <Smartphone className="size-4 shrink-0 text-muted" />
            <span className="truncate font-mono text-[12.5px] text-ink">{url}</span>
          </span>
          <button
            type="button"
            onClick={() => copy(url)}
            className="inline-grid size-7 shrink-0 place-items-center rounded-md text-muted transition hover:bg-surface-muted hover:text-ink"
            title="Скопировать адрес"
            aria-label={`Скопировать ${url}`}
          >
            {copied === url ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
          </button>
        </div>
      ))}
    </div>
  );
}
