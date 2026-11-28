"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sendApprovalToClient } from "@/app/(app)/orders/actions";

export function SendApprovalButton({ orderId }: { orderId: number }) {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await sendApprovalToClient(orderId);
          if (!res.ok) {
            toast.error(res.error || "Не отправилось");
            return;
          }
          toast.success("Клиенту ушло согласование в MAX");
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
      Клиенту в MAX
    </Button>
  );
}
