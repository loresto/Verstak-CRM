"use client";

import { useState, useTransition } from "react";
import { CalendarSearch, Clock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { findSlots } from "@/app/(app)/bookings/actions";
import type { FreeSlot } from "@/lib/types";
import { fmtDayLong } from "@/lib/date";

export function FreeSlotsDialog({
  masters,
  onPick,
}: {
  masters: { id: number; name: string }[];
  onPick: (slot: FreeSlot, duration: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [duration, setDuration] = useState(60);
  const [post, setPost] = useState("");
  const [master, setMaster] = useState("");
  const [slots, setSlots] = useState<FreeSlot[] | null>(null);
  const [pending, start] = useTransition();

  function search() {
    start(async () => {
      const res = await findSlots({
        duration,
        post: post ? Number(post) : undefined,
        masterId: master ? Number(master) : undefined,
      });
      if (!res.ok) {
        toast.error(res.error || "Не получилось найти окна");
        return;
      }
      setSlots(res.slots);
    });
  }

  const grouped = new Map<string, FreeSlot[]>();
  for (const s of slots ?? []) {
    const list = grouped.get(s.date) ?? [];
    list.push(s);
    grouped.set(s.date, list);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setSlots(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" aria-label="Подобрать свободное окно">
          <CalendarSearch className="size-4" />
          <span className="hidden sm:inline">Свободное окно</span>
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Подбор свободного окна"
        description="Укажите, сколько времени нужно на работы — покажем ближайшие свободные слоты с учётом постов и мастеров."
        wide
      >
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
          <Field label="Длительность, мин">
            <Input
              type="number"
              min={5}
              max={600}
              step={5}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) || 60)}
            />
          </Field>
          <Field label="Пост">
            <Select value={post} onChange={(e) => setPost(e.target.value)}>
              <option value="">Любой</option>
              <option value="1">Пост 1</option>
              <option value="2">Пост 2</option>
            </Select>
          </Field>
          <Field label="Мастер">
            <Select value={master} onChange={(e) => setMaster(e.target.value)}>
              <option value="">Любой</option>
              {masters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <Button type="button" disabled={pending} onClick={search}>
            {pending ? "Ищем…" : "Найти окна"}
          </Button>
          <span className="text-[11.5px] text-muted">Ближайшие 14 дней, часы работы из настроек</span>
        </div>

        {slots ? (
          slots.length === 0 ? (
            <p className="mt-4 rounded-xl bg-warning-soft px-3 py-2.5 text-[12.5px] text-warning">
              Свободных окон на две недели нет. Попробуйте уменьшить длительность или снять фильтр по
              мастеру.
            </p>
          ) : (
            <div className="mt-4 max-h-[380px] space-y-3 overflow-y-auto scrollbar-thin">
              {[...grouped.entries()].map(([date, list]) => (
                <div key={date}>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    {fmtDayLong(date)}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {list.map((s) => (
                      <button
                        key={s.startAt + s.post}
                        type="button"
                        onClick={() => {
                          onPick(s, duration);
                          setOpen(false);
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[12px] tabular-nums transition-colors hover:border-brand/40 hover:bg-brand-soft/40"
                      >
                        <Clock className="size-3.5 text-muted" />
                        {s.time}
                        <span className="text-[10px] text-muted">· пост {s.post}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
