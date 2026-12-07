import { redirect } from "next/navigation";
import { CalendarOff, Trash2 } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { listMasters, staffAbsences } from "@/lib/queries";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { AbsenceForm } from "@/components/schedule/absence-form";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Empty } from "@/components/empty";
import { fmtDate } from "@/lib/date";
import { deleteAbsence } from "./actions";

export const dynamic = "force-dynamic";

const KIND_LABELS: Record<string, string> = { vacation: "Отпуск", sick: "Больничный", off: "Выходной" };
const kindLabel = (k: string) => KIND_LABELS[k] ?? k;

export default async function SchedulePage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "master") redirect("/work");

  const masters = listMasters();
  const rows = staffAbsences();
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader
        title="График отсутствий"
        subtitle="Отпуска, больничные и выходные мастеров: в эти дни запись к ним не ставится"
      >
        <span className="text-[11.5px] text-muted">Ближайшие: {rows.length}</span>
      </PageHeader>

      <Card className="mb-4 p-4">
        <AbsenceForm masters={masters.map((m) => ({ id: m.id, name: m.name }))} today={today} />
      </Card>

      <Card>
        {rows.length === 0 ? (
          <Empty
            title="Отсутствий нет"
            hint="Добавьте отпуск или выходной — запись перестанет ставиться к мастеру в эти дни."
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <th>Мастер</th>
                <th>Период</th>
                <th>Причина</th>
                <th>Комментарий</th>
                <th className="w-10"><span className="sr-only">Удалить</span></th>
              </tr>
            </THead>
            <TBody>
              {rows.map((a) => {
                const past = a.date_to < today;
                return (
                  <Row key={a.id} className={past ? "text-muted" : undefined}>
                    <td className="font-medium">{a.user_name}</td>
                    <td className="whitespace-nowrap text-[12.5px]">
                      {fmtDate(a.date_from)}
                      {a.date_to !== a.date_from ? ` — ${fmtDate(a.date_to)}` : ""}
                    </td>
                    <td className="text-[12.5px]">{kindLabel(a.kind)}</td>
                    <td className="max-w-[280px] truncate text-[12px] text-muted">{a.note || "—"}</td>
                    <td>
                      <form action={deleteAbsence.bind(null, a.id)}>
                        <button
                          type="submit"
                          title="Убрать отсутствие"
                          className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-danger"
                        >
                          <Trash2 className="size-4" />
                          <span className="sr-only">Удалить</span>
                        </button>
                      </form>
                    </td>
                  </Row>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>

      <p className="mt-4 flex items-center gap-1.5 text-[11.5px] text-muted">
        <CalendarOff className="size-3.5" /> Запись в эти дни не создаётся — сервер проверит отпуск при сохранении.
      </p>
    </div>
  );
}
