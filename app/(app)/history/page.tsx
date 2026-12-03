import Link from "next/link";
import { redirect } from "next/navigation";
import { History, Filter, RotateCcw } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { auditFeed, auditUsers } from "@/lib/queries";
import { actionLabel, entityHref, entityLabel } from "@/lib/audit-labels";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Empty } from "@/components/empty";
import { fmtDateTime } from "@/lib/date";

export const dynamic = "force-dynamic";

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string; entity?: string; action?: string; from?: string; to?: string }>;
}) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "master") redirect("/work");

  const sp = await searchParams;
  const userId = Number(sp.user) || undefined;
  const entity = sp.entity || "";
  const action = sp.action || "";
  const from = sp.from || "";
  const to = sp.to || "";

  const rows = auditFeed({ userId, entity, action, from, to, limit: 300 });
  const users = auditUsers();

  const actionPrefixes = [
    ["order", "Наряды"],
    ["item", "Позиции нарядов"],
    ["booking", "Записи"],
    ["client", "Клиенты"],
    ["vehicle", "Автомобили"],
    ["service", "Прайс работ"],
    ["part", "Запчасти"],
    ["document", "Документы"],
    ["broadcast", "Рассылки"],
    ["user", "Сотрудники"],
    ["settings", "Настройки"],
    ["bot", "MAX-бот"],
    ["login", "Входы"],
  ];

  const entities = ["order", "client", "vehicle", "service", "part", "document", "booking", "user", "broadcast"];
  const hasFilter = Boolean(userId || entity || action || from || to);

  return (
    <div>
      <PageHeader title="История" subtitle="Кто и что менял в CRM: наряды, деньги, прайс, клиенты">
        <Badge tone="slate" className="h-7 px-3">
          <History className="size-3.5" /> {rows.length} записей
        </Badge>
      </PageHeader>

      <Card className="mb-4 p-4">
        <form className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-6">
          <div>
            <Label>Сотрудник</Label>
            <Select name="user" defaultValue={userId ? String(userId) : ""}>
              <option value="">Все</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Раздел</Label>
            <Select name="action" defaultValue={action}>
              <option value="">Все действия</option>
              {actionPrefixes.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Сущность</Label>
            <Select name="entity" defaultValue={entity}>
              <option value="">Любая</option>
              {entities.map((e) => (
                <option key={e} value={e}>
                  {entityLabel(e)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>С даты</Label>
            <Input name="from" type="date" defaultValue={from} />
          </div>
          <div>
            <Label>По дату</Label>
            <Input name="to" type="date" defaultValue={to} />
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit" className="flex-1">
              <Filter className="size-4" /> Показать
            </Button>
            {hasFilter ? (
              <Button asChild variant="ghost" size="icon" aria-label="Сбросить фильтры">
                <Link href="/history">
                  <RotateCcw className="size-4" />
                </Link>
              </Button>
            ) : null}
          </div>
        </form>
      </Card>

      <Card>
        {rows.length === 0 ? (
          <Empty
            title="Записей нет"
            hint={hasFilter ? "Попробуйте снять фильтры или расширить период." : "Действия появятся здесь автоматически."}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <th>Когда</th>
                <th>Кто</th>
                <th>Действие</th>
                <th>Объект</th>
                <th>Детали</th>
              </tr>
            </THead>
            <TBody>
              {rows.map((r) => {
                const href = entityHref(r.entity, r.entity_id);
                return (
                  <Row key={r.id}>
                    <td className="whitespace-nowrap text-[12px] text-muted">{fmtDateTime(r.created_at)}</td>
                    <td className="whitespace-nowrap text-[12.5px]">{r.user_name || "система"}</td>
                    <td className="text-[12.5px]">
                      <span className="font-medium">{actionLabel(r.action)}</span>
                      <span className="ml-1.5 font-mono text-[10.5px] text-muted">{r.action}</span>
                    </td>
                    <td className="whitespace-nowrap text-[12.5px]">
                      {href ? (
                        <Link href={href} className="text-brand hover:underline">
                          {entityLabel(r.entity)} №{r.entity_id}
                        </Link>
                      ) : r.entity ? (
                        `${entityLabel(r.entity)}${r.entity_id ? ` №${r.entity_id}` : ""}`
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="max-w-[320px] font-mono text-[11px] text-muted">
                      <span className="line-clamp-2">{r.meta || "—"}</span>
                    </td>
                  </Row>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>

      <p className="mt-4 text-[11.5px] text-muted">
        Показываем до 300 последних событий. Пароли и токены в журнал не попадают.
      </p>
    </div>
  );
}
