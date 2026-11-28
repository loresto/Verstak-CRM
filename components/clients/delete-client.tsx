"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteClient } from "@/app/(app)/clients/actions";

export function DeleteClientButton({ id, name }: { id: number; name: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Button
      variant="danger-ghost"
      size="sm"
      disabled={pending}
      onClick={() => {
        if (!confirm(`Удалить клиента «${name}» и все его автомобили? История нарядов останется.`)) return;
        start(async () => {
          const res = await deleteClient(id);
          if (!res.ok) { toast.error(res.error || "Не удалилось"); return; }
          toast.success("Клиент удалён");
          router.push("/clients");
        });
      }}
    >
      <Trash2 className="size-3.5" /> Удалить
    </Button>
  );
}
