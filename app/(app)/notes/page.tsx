import { redirect } from "next/navigation";
import { Pin, PinOff, StickyNote, Trash2 } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtDateTime } from "@/lib/date";
import { sqlite } from "@/lib/db";
import { addNote, deleteNote, toggleNotePin } from "./actions";

export const dynamic = "force-dynamic";

type NoteRow = {
  id: number;
  text: string;
  pinned: number;
  created_at: string;
  created_by: number | null;
  author: string | null;
};

export default async function NotesPage() {
  const me = await currentUser();
  if (!me) redirect("/login");

  // Заметки общие для смены: мастер пишет «передать ключи», приёмщик — «клиент ждёт звонка».
  const rows = sqlite
    .prepare(
      `SELECT n.id, n.text, n.pinned, n.created_at, n.created_by, u.name AS author
         FROM notes n
         LEFT JOIN users u ON u.id = n.created_by
        ORDER BY n.pinned DESC, n.id DESC
        LIMIT 200`
    )
    .all() as NoteRow[];

  return (
    <div>
      <PageHeader
        title="Заметки"
        subtitle="Для мастеров и приёмщиков: что передать, проверить, не забыть к следующей смене"
      >
        <span className="text-[11.5px] text-muted">Всего: {rows.length}</span>
      </PageHeader>

      <Card className="mb-4 p-4">
        <form action={addNote} className="space-y-2">
          <textarea
            name="text"
            required
            maxLength={2000}
            rows={3}
            placeholder="Например: Павлу передать ключи от Ford Focus, клиент вернётся в 18:00"
            className="w-full resize-y rounded-xl border border-line bg-surface px-3 py-2 text-[13.5px] leading-relaxed outline-none transition placeholder:text-muted-soft focus:border-brand"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-[12px] text-muted">
              <input type="checkbox" name="pinned" className="size-4 rounded border-line" />
              Закрепить сверху
            </label>
            <Button type="submit" size="sm">
              <StickyNote className="size-4" /> Добавить заметку
            </Button>
          </div>
        </form>
      </Card>

      {rows.length === 0 ? (
        <Card className="p-5 text-[12.5px] text-muted">
          Пока пусто. Заметка увидят все сотрудники — удобно для передачи смены.
        </Card>
      ) : (
        <div className="space-y-2">
          {rows.map((n) => {
            const mine = n.created_by === me.id;
            const canDelete = mine || me.role === "admin";
            return (
              <Card key={n.id} className={n.pinned ? "border-brand/30 p-4" : "p-4"}>
                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">{n.text}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-muted">
                    {n.author || "—"} · {fmtDateTime(n.created_at)}
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    <form action={toggleNotePin.bind(null, n.id)}>
                      <button
                        type="submit"
                        title={n.pinned ? "Открепить" : "Закрепить сверху"}
                        className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-ink"
                      >
                        {n.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
                        <span className="sr-only">{n.pinned ? "Открепить" : "Закрепить"}</span>
                      </button>
                    </form>
                    {canDelete ? (
                      <form action={deleteNote.bind(null, n.id)}>
                        <button
                          type="submit"
                          title="Удалить заметку"
                          className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-danger"
                        >
                          <Trash2 className="size-4" />
                          <span className="sr-only">Удалить</span>
                        </button>
                      </form>
                    ) : null}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
