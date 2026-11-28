"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteOrderPhoto } from "@/app/(app)/orders/actions";

export type OrderPhoto = {
  id: number;
  kind: string;
  url: string;
  created_at: string;
  author: string | null;
};

export function OrderPhotos({ orderId, photos }: { orderId: number; photos: OrderPhoto[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState<"before" | "after" | null>(null);
  const beforeRef = useRef<HTMLInputElement>(null);
  const afterRef = useRef<HTMLInputElement>(null);

  async function upload(kind: "before" | "after", files: FileList | null) {
    if (!files?.length) return;
    setUploading(kind);
    let ok = 0;
    for (const file of Array.from(files)) {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", kind);
      const res = await fetch(`/api/orders/${orderId}/photos`, { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        toast.error(data.error || `Не загрузилось: ${file.name}`);
        continue;
      }
      ok++;
    }
    setUploading(null);
    if (ok) {
      toast.success(`Добавлено фото: ${ok}`);
      router.refresh();
    }
  }

  const groups = [
    { kind: "before", label: "До ремонта", ref: beforeRef },
    { kind: "after", label: "После ремонта", ref: afterRef },
  ] as const;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={uploading !== null}
          onClick={() => beforeRef.current?.click()}
        >
          {uploading === "before" ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
          Фото «до»
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={uploading !== null}
          onClick={() => afterRef.current?.click()}
        >
          {uploading === "after" ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
          Фото «после»
        </Button>
        {groups.map((g) => (
          <input
            key={g.kind}
            ref={g.ref}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="hidden"
            onChange={(e) => {
              void upload(g.kind, e.target.files);
              e.target.value = "";
            }}
          />
        ))}
      </div>

      {photos.length === 0 ? (
        <p className="rounded-xl bg-surface-hover px-3 py-2.5 text-[11.5px] text-muted">
          Снимите машину при приёмке и после работ — спорные повреждения будет видно на фото. До 8 МБ,
          можно несколько сразу.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {photos.map((p) => (
            <div key={p.id} className="group relative overflow-hidden rounded-lg border border-line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.kind === "after" ? "Фото после ремонта" : "Фото до ремонта"} className="h-24 w-full object-cover" />
              <span className="absolute left-1.5 top-1.5 rounded bg-surface/90 px-1.5 py-0.5 text-[9.5px] font-medium">
                {p.kind === "after" ? "после" : "до"}
              </span>
              <button
                type="button"
                title="Удалить фото"
                disabled={pending}
                onClick={() => {
                  if (!confirm("Удалить фото?")) return;
                  start(async () => {
                    const res = await deleteOrderPhoto(p.id);
                    if (!res.ok) {
                      toast.error(res.error || "Не удалилось");
                      return;
                    }
                    toast.success("Фото удалено");
                    router.refresh();
                  });
                }}
                className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-md bg-surface/90 text-danger opacity-0 transition group-hover:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </button>
              <p className="truncate px-1.5 py-1 text-[9.5px] text-muted">
                {p.created_at.slice(11, 16)} {p.author ? `· ${p.author.split(" ")[0]}` : ""}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
