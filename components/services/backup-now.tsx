"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DatabaseBackup, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { backupNow } from "@/app/(app)/services/actions";

export function BackupNowButton() {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await backupNow();
          if (!res.ok) {
            toast.error(res.error || "Копия не создалась");
            return;
          }
          toast.success(`Копия готова: ${res.name}`);
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <DatabaseBackup className="size-4" />}
      Сделать копию
    </Button>
  );
}
