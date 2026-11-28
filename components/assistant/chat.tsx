"use client";

import { useRef, useState, useEffect } from "react";
import { Sparkles, Send, Loader2, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import {
  askAssistant,
  proposeAgentAction,
  runAgentAction,
  type AgentProposal,
} from "@/app/(app)/assistant/actions";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "Сколько мы заработали за неделю?",
  "Какие наряды готовы к выдаче?",
  "Кто из мастеров загружен больше всех?",
  "Есть ли долги по нарядам?",
  "Какие записи на завтра?",
  "Что чаще всего заказывают?",
];

export function AssistantChat() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<AgentProposal | null>(null);
  const [running, setRunning] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setText("");
    setProposal(null);
    setMessages((m) => [...m, { role: "user", content: q }]);
    setBusy(true);

    // Сначала проверяем, не команда ли это агенту («перенеси запись 3 на …»).
    // Действие выполнится только после подтверждения ниже.
    const check = await proposeAgentAction(q);
    if (check.ok && check.proposal) {
      setBusy(false);
      setProposal(check.proposal);
      return;
    }

    const history = messages.slice(-6);
    const res = await askAssistant(q, history);
    setBusy(false);
    setMessages((m) => [
      ...m,
      {
        role: "assistant",
        content: res.ok ? res.answer || "" : res.error || "Не получилось получить ответ",
      },
    ]);
  }

  return (
    <div className="flex min-h-[520px] flex-col rounded-xl2 border border-line bg-surface card-shadow">
      <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
        <span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand">
          <Sparkles className="size-4" />
        </span>
        <div>
          <p className="text-[14px] font-semibold">Ассистент CRM</p>
          <p className="text-[11.5px] text-muted">Знает записи, наряды, выручку и загрузку мастеров</p>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 scrollbar-thin">
        {messages.length === 0 ? (
          <div className="grid h-full place-items-center py-6">
            <div className="max-w-md text-center">
              <p className="text-[14px] font-medium">Спросите что угодно по делам сервиса</p>
              <p className="mt-1 text-[12.5px] text-muted">
                Например: сколько заработали, кто перегружен, что готово к выдаче.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => ask(s)}
                    className="rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] text-muted transition hover:border-brand/30 hover:text-brand"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((m, i) => (
            <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed",
                  m.role === "user"
                    ? "bg-brand text-white"
                    : "bg-surface-sunken text-ink"
                )}
              >
                {m.content}
              </div>
            </div>
          ))
        )}
        {busy ? (
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <Loader2 className="size-3.5 animate-spin" /> Думаю над цифрами…
          </div>
        ) : null}

        {proposal ? (
          <div className="rounded-xl border border-warning-line bg-warning-soft px-4 py-3">
            <p className="text-[12.5px] font-medium text-ink">Агент предлагает действие</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink">{proposal.summary}</p>
            <p className="mt-1 text-[11.5px] text-muted">Ничего не изменилось, пока вы не подтвердите.</p>
            <div className="mt-2.5 flex gap-2">
              <Button
                size="sm"
                disabled={running}
                onClick={async () => {
                  setRunning(true);
                  const res = await runAgentAction(proposal);
                  setRunning(false);
                  setProposal(null);
                  setMessages((m) => [
                    ...m,
                    { role: "assistant", content: res.ok ? res.text : `Не выполнил: ${res.text}` },
                  ]);
                }}
              >
                {running ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                Выполнить
              </Button>
              <Button variant="secondary" size="sm" disabled={running} onClick={() => setProposal(null)}>
                <X className="size-4" /> Отмена
              </Button>
            </div>
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      <form
        className="flex items-end gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask(text);
            }
          }}
          placeholder="Вопрос или команда: «перенеси запись 3 на 24.11 в 14:00»"
          className="min-h-10 flex-1 resize-none py-2"
          rows={1}
        />
        <Button type="submit" size="icon" disabled={busy || !text.trim()} aria-label="Отправить">
          <Send className="size-4" />
        </Button>
      </form>
    </div>
  );
}
