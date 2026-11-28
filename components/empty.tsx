import { Inbox } from "lucide-react";

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="grid place-items-center px-6 py-14 text-center">
      <div className="mb-3 grid size-11 place-items-center rounded-2xl bg-surface-sunken text-muted">
        <Inbox className="size-5" />
      </div>
      <p className="text-sm font-medium">{title}</p>
      {hint ? <p className="mt-1 max-w-sm text-[12.5px] text-muted">{hint}</p> : null}
    </div>
  );
}
