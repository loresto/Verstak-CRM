"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintClientQr() {
  return (
    <Button variant="secondary" size="sm" className="print:hidden" onClick={() => window.print()}>
      <Printer className="size-4" /> Печать
    </Button>
  );
}
