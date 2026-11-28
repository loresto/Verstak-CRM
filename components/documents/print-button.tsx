"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton({ documentId, className }: { documentId: number; className?: string }) {
  return (
    <Button
      variant="secondary"
      size="sm"
      className={className}
      onClick={() => window.open(`/documents/${documentId}/print`, "_blank")}
    >
      <Printer className="size-4" /> Печать
    </Button>
  );
}

export function PrintNowButton({ className }: { className?: string }) {
  return (
    <Button size="sm" className={className} onClick={() => window.print()}>
      <Printer className="size-4" /> Печать / Сохранить в PDF
    </Button>
  );
}
