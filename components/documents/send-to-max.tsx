"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sendDocumentToMax } from "@/app/(app)/documents/actions";

export function SendDocumentToMax({ documentId }: { documentId: number }) {
  const [pending, start] = useTransition();

  return (
    <Button
      variant="ghost"
      size="icon"
      title="Отправить клиенту в MAX"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await sendDocumentToMax(documentId);
          if (!res.ok) {
            toast.error(res.error || "Не отправилось");
            return;
          }
          toast.success("Документ отправлен клиенту в MAX");
        })
      }
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
    </Button>
  );
}
