"use client";

import { useState, useTransition } from "react";
import { Activity, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { testAI } from "@/app/(app)/settings/actions";

export function AiTestButton() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<string | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await testAI();
            setResult(r.ok ? `Модель ${r.model} отвечает` : `Ошибка: ${r.error || "нет ответа"}`);
          })
        }
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Activity className="size-4" />}
        Проверить модель
      </Button>
      {result ? (
        <span className={`text-[12px] ${result.startsWith("Модель") ? "text-success" : "text-danger"}`}>
          {result}
        </span>
      ) : null}
    </div>
  );
}
