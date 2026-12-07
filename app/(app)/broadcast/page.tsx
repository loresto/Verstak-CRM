import { redirect } from "next/navigation";
import { MessageSquare, Send, Bot } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { broadcastCounts, broadcastHistory, broadcastReach, carsInWork, clientsWithMax } from "@/lib/queries";
import { BROADCAST_KINDS } from "@/lib/constants";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Empty } from "@/components/empty";
import { BroadcastComposer } from "@/components/broadcast/composer";
import { CarsInWork } from "@/components/broadcast/car-status";
import { readSettings } from "@/lib/settings";
import { fmtDateTime } from "@/lib/date";

export const dynamic = "force-dynamic";

export default async function BroadcastPage({
  searchParams,
}: {
  searchParams: Promise<{ clients?: string }>;
}) {
  const sp = await searchParams;
  // Адресная рассылка: id приходят из списка клиентов через «В рассылку».
  const targetIds = (sp.clients || "")
    .split(",")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 500);
  const targetCount = clientsWithMax(targetIds);
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "admin") redirect("/work");

  const counts = broadcastCounts();
  const reach = broadcastReach();
  const history = broadcastHistory(12);
  const cars = carsInWork();
  const s = readSettings(["bot_token", "bot_enabled"]);
  const botReady = Boolean(s.bot_token);

  const kindLabel = (k: string) => BROADCAST_KINDS.find((x) => x.value === k)?.label ?? k;

  return (
    <div>
      <PageHeader
        title="Рассылка"
        subtitle="Сообщения клиентам в MAX: готовность машины, статусы, сезонные напоминания"
      >
        <Badge tone={botReady ? "green" : "amber"} className="h-7 px-3">
          <Bot className="size-3.5" /> {botReady ? "MAX подключён" : "Нет токена MAX"}
        </Badge>
      </PageHeader>

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <BroadcastComposer
            counts={counts}
            target={targetIds.length ? { ids: targetIds, count: targetCount } : undefined}
          />
          <CarsInWork cars={cars} />
        </div>

        <aside className="space-y-4">
          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold">
              <MessageSquare className="size-4 text-muted" /> Кому уйдёт
            </h2>
            <ul className="mt-3 space-y-2 text-[12.5px] leading-relaxed text-muted">
              <li>• Только клиенты с привязкой к MAX-боту — остальным сообщение не отправить.</li>
              <li>• Привязка появляется, когда клиент пишет боту со своего номера.</li>
              <li>• Шаблоны подставляют имя, машину, номер наряда, сумму и статус.</li>
              <li>• Каждая отправка пишется в историю и в переписку бота.</li>
            </ul>
            <div className="mt-4 space-y-1.5 text-[12.5px]">
              {BROADCAST_KINDS.map((k) => (
                <div key={k.value} className="flex items-center justify-between gap-2">
                  <span className="text-muted">{k.label}</span>
                  <span className="font-medium tabular-nums">{counts[k.value]}</span>
                </div>
              ))}
              <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
                <span className="text-muted">Всего клиентов в боте</span>
                <span className="font-semibold tabular-nums">{reach}</span>
              </div>
            </div>
          </Card>

          <Card className="p-5 text-[12px] text-muted">
            <p className="font-medium text-ink">Если сообщения не уходят</p>
            <p className="mt-1.5">
              Проверьте токен и имя бота в разделе «MAX-бот». Ошибки по каждому получателю видны в
              истории ниже.
            </p>
          </Card>
        </aside>
      </div>

      <Card className="mt-4">
        <div className="flex items-center justify-between p-5 pb-3">
          <div>
            <h2 className="text-[15px] font-semibold">История рассылок</h2>
            <p className="text-[12.5px] text-muted">Последние 12 отправок</p>
          </div>
          <Send className="size-4 text-muted" />
        </div>
        {history.length === 0 ? (
          <Empty title="Рассылок ещё не было" hint="Соберите первое сообщение слева." />
        ) : (
          <Table>
            <THead>
              <tr>
                <th>Когда</th>
                <th>Аудитория</th>
                <th>Текст</th>
                <th className="text-right">Отправлено</th>
                <th className="text-right">Ошибки</th>
                <th>Автор</th>
              </tr>
            </THead>
            <TBody>
              {history.map((h) => (
                <Row key={h.id}>
                  <td className="whitespace-nowrap text-[12px] text-muted">{fmtDateTime(h.created_at)}</td>
                  <td className="whitespace-nowrap text-[12.5px]">{kindLabel(h.kind)}</td>
                  <td className="max-w-[420px] text-[12px] text-muted">
                    <span className="line-clamp-2 whitespace-pre-wrap">{h.text}</span>
                  </td>
                  <td className="text-right text-[12.5px] font-medium tabular-nums">{h.sent}</td>
                  <td className="text-right text-[12.5px] tabular-nums">
                    <span className={h.failed ? "text-danger" : "text-muted"}>{h.failed}</span>
                  </td>
                  <td className="whitespace-nowrap text-[12px] text-muted">{h.user_name || "—"}</td>
                </Row>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
