import { Sparkles, ShieldCheck } from "lucide-react";
import { AssistantChat } from "@/components/assistant/chat";
import { AssistantInsights } from "@/components/assistant/insights";
import { systemInsights } from "@/lib/insights";
import { PageHeader } from "@/components/page-header";
import { aiInfo } from "@/lib/ai";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readSettings } from "@/lib/settings";
import { saveRevenueGoal } from "./actions";

export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const info = aiInfo();
  const goal = Number(readSettings(["revenue_goal_month"]).revenue_goal_month) || 0;
  return (
    <div>
      <PageHeader
        title="ИИ-ассистент"
        subtitle="Ответы по реальным данным CRM: записи, наряды, деньги, мастера"
      >
        <Badge tone="violet" className="h-7 px-3">
          <Sparkles className="size-3.5" /> {info.model}
        </Badge>
      </PageHeader>

      <div className="mb-4">
        <AssistantInsights items={systemInsights()} />
      </div>

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-4">
        <div className="lg:col-span-3">
          <AssistantChat />
        </div>
        <aside className="space-y-4">
          <div className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold">
              <ShieldCheck className="size-4 text-muted" /> Как это работает
            </h2>
            <ul className="mt-3 space-y-2 text-[12.5px] leading-relaxed text-muted">
              <li>• Ассистент получает срез базы: сегодняшние записи, активные наряды, выручку и долги.</li>
              <li>• Никаких выдуманных цифр: если данных нет — так и скажет.</li>
              <li>• Модель и адрес API меняются в настройках, по умолчанию — локальная Ollama.</li>
            </ul>
          </div>
          <div className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
            <h2 className="text-[14px] font-semibold">Цель на месяц</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              Агент сравнит её с фактом и подскажет, сколько нужно добирать в день.
            </p>
            <form action={saveRevenueGoal} className="mt-3 flex items-end gap-2">
              <label className="flex-1 text-[11.5px] text-muted">
                Выручка, ₽
                <Input
                  name="goal"
                  type="number"
                  min={0}
                  step={1000}
                  defaultValue={goal || ""}
                  placeholder="например, 500000"
                  className="mt-1"
                />
              </label>
              <Button type="submit" size="sm">
                Сохранить
              </Button>
            </form>
          </div>

          <div className="rounded-xl2 border border-line bg-surface p-5 text-[12px] text-muted card-shadow">
            <p className="font-medium text-ink">Модель</p>
            <p className="mt-1 break-all font-mono text-[11px]">{info.model}</p>
            <p className="mt-2 break-all font-mono text-[11px]">{info.baseURL}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
