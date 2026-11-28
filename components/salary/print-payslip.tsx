"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintPayslip() {
  return (
    <Button variant="secondary" size="sm" onClick={() => window.print()}>
      <Printer className="size-4" /> Печать
    </Button>
  );
}
