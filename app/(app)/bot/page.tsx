import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Empty } from "@/components/empty";
import { flushOutboxNow, saveBot } from "./actions";
import { outboxStats } from "@/lib/notify";
import { BotCheck, ManualLink, ReminderRun, TestSend, Unlink } from "@/components/bot/tools";
import { StartBotButton } from "@/components/bot/start-bot-button";
import { StaffMaxLink } from "@/components/settings/staff-max-link";
import { botWorkerOnline } from "@/lib/bot/status";
import { fmtPhone } from "@/lib/utils";
import { fmtDateTime } from "@/lib/date";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function BotPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; flushed?: string; failed?: string }>;
}) {
  const sp = await searchParams;
  const me = await currentUser();
  if (!me) redirect("/login");
  const s = readSettings();
  const isAdmin = me.role === "admin";
  const outbox = outboxStats();
  const botOnline = botWorkerOnline(s.bot_last_poll);

  const links = sqlite
    .prepare(
      "SELECT l.*, c.name AS client_name FROM bot_links l LEFT JOIN clients c ON c.phone = l.phone ORDER BY l.created_at DESC LIMIT 50"
    )
    .all() as { id: number; phone: string; max_user_id: string; name: string | null; client_name: string | null; created_at: string }[];

  // Мастера: кто уже привязан к MAX, а кого нужно подключить — иначе отметки работ
  // и уведомления о записях не работают.
  const masters = sqlite
    .prepare("SELECT id, name, active, max_id FROM users WHERE role = 'master' ORDER BY active DESC, name")
    .all() as { id: number; name: string; active: number; max_id: string | null }[];
  const linkedMasters = masters.filter((m) => m.max_id).length;

  const messages = sqlite
    .prepare("SELECT * FROM bot_messages ORDER BY id DESC LIMIT 30")
    .all() as { id: number; chat_id: string; direction: string; text: string; created_at: string }[];

  const today = (
    sqlite
      .prepare("SELECT COUNT(*) c FROM bot_messages WHERE date(created_at)=date('now','localtime')")
      .get() as { c: number }
  ).c;

  return (
    <div>
      <PageHeader title="MAX-бот" subtitle="ИИ-администратор в мессенджере MAX: отвечает клиентам и записывает на ремонт">
        <Badge tone={s.bot_enabled === "1" ? "green" : "slate"} dot className="h-7 px-3">
          {s.bot_enabled === "1" ? "включён" : "выключен"}
        </Badge>
        <Badge tone="blue" className="h-7 px-3">{today} сообщений сегодня</Badge>
      </PageHeader>

      {sp.saved ? (
        <p className="mb-4 rounded-xl bg-success-soft px-4 py-2.5 text-[12.5px] text-success">
          Настройки бота сохранены. Перезапуск воркера не нужен — он читает токен при старте.
        </p>
      ) : null}
      {sp.error === "rights" ? (
        <p className="mb-4 rounded-xl bg-danger-soft px-4 py-2.5 text-[12.5px] text-danger">
          Менять настройки бота может администратор.
        </p>
      ) : null}
      {sp.flushed !== undefined ? (
        <p className="mb-4 rounded-xl bg-success-soft px-4 py-2.5 text-[12.5px] text-success">
          Очередь отправлена: {sp.flushed} сообщений
          {Number(sp.failed) > 0 ? `, не ушло ${sp.failed} — останутся в очереди` : ""}.
        </p>
      ) : null}

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-[15px] font-semibold">Подключение</h2>
          <p className="text-[12.5px] text-muted">Токен выдаётся в кабинете MAX для ботов (platform-api2.max.ru)</p>
          <form action={saveBot} className="mt-4 space-y-4">
            <Field label="Токен бота" hint="Пустое поле — оставить прежний токен">
              <Input name="bot_token" type="password" placeholder={s.bot_token ? "•••••••• (задан)" : "вставьте токен"} autoComplete="off" />
            </Field>
            <Field
              label="MAX ID администратора"
              hint="Кому присылать уведомления о готовых нарядах. Узнать: администратор пишет боту любое сообщение — id появится в журнале ниже"
            >
              <Input name="bot_admin_max_id" defaultValue={s.bot_admin_max_id} placeholder="например, 123456789" />
            </Field>
            <Field
              label="Напоминать о записи за, часов"
              hint="Клиенту уйдёт сообщение в MAX за указанное время до визита"
            >
              <Input
                name="bot_reminder_hours"
                type="number"
                min={1}
                max={48}
                defaultValue={s.bot_reminder_hours}
                className="max-w-[140px]"
              />
            </Field>
            <Field label="Персона и правила ответов" hint="Это системная инструкция для ИИ">
              <Textarea name="bot_persona" defaultValue={s.bot_persona} className="min-h-32" />
            </Field>
            <label className="flex items-center gap-2.5 text-[13px]">
              <input
                type="checkbox"
                name="bot_notify_admin"
                defaultChecked={s.bot_notify_admin === "1"}
                className="size-4 rounded border-line accent-brand"
              />
              Уведомлять администратора о выполненных нарядах
            </label>
            <label className="flex items-center gap-2.5 text-[13px]">
              <input
                type="checkbox"
                name="bot_rating"
                defaultChecked={s.bot_rating !== "0"}
                className="size-4 rounded border-line accent-brand"
              />
              Просить оценку 1–5 после выдачи автомобиля
            </label>
            <label className="flex items-center gap-2.5 text-[13px]">
              <input
                type="checkbox"
                name="bot_enabled"
                defaultChecked={s.bot_enabled === "1"}
                className="size-4 rounded border-line accent-brand"
              />
              Включить приём сообщений
            </label>
            <Button type="submit" disabled={!isAdmin}>
              {isAdmin ? "Сохранить" : "Только администратор"}
            </Button>
          </form>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Состояние</h2>
            <dl className="mt-3 space-y-2 text-[12.5px]">
              <div className="flex justify-between"><dt className="text-muted">Токен</dt><dd>{s.bot_token ? "задан" : "нет"}</dd></div>
              <div className="flex justify-between">
                <dt className="text-muted">Воркер бота</dt>
                <dd className={botOnline ? "text-success" : "text-danger"}>
                  {botOnline ? "работает" : "не запущен"}
                </dd>
              </div>
              <div className="flex justify-between"><dt className="text-muted">Последний опрос</dt><dd>{s.bot_last_poll ? s.bot_last_poll.slice(11, 16) : "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Привязано клиентов</dt><dd>{links.length}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Модель</dt><dd className="max-w-[150px] truncate">{s.ai_model}</dd></div>
              <div className="flex justify-between">
                <dt className="text-muted">Очередь уведомлений</dt>
                <dd className={outbox.pending > 0 ? "text-warning" : undefined}>{outbox.pending}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Ошибки отправки</dt>
                <dd className={outbox.error > 0 ? "text-danger" : undefined}>{outbox.error}</dd>
              </div>
              <div className="flex justify-between"><dt className="text-muted">Отправлено за сутки</dt><dd>{outbox.sent24}</dd></div>
            </dl>
            <div className="mt-4 space-y-2 border-t border-line pt-4">
              {isAdmin ? <StartBotButton online={botOnline} lastPoll={s.bot_last_poll} /> : null}
              {!botOnline ? (
                <p className="text-[11px] leading-relaxed text-muted">
                  Пока воркер не запущен, бот не читает сообщения из MAX. Кнопка поднимает его на этом
                  компьютере; после перезагрузки компьютера его нужно запустить снова.
                </p>
              ) : null}
              <BotCheck />
              {isAdmin ? (
                <form action={flushOutboxNow}>
                  <Button type="submit" variant="secondary" size="sm" className="w-full">
                    Отправить очередь
                  </Button>
                </form>
              ) : null}
              <p className="text-[11px] leading-relaxed text-muted">
                Сообщения хранятся в очереди до 5 попыток и уходят повторно сами. Кнопка
                отправляет очередь сразу и повторяет ошибки.
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Напоминания</h2>
            <p className="mt-1 text-[12.5px] text-muted">
              За {s.bot_reminder_hours} ч до записи и оценка после выдачи. Воркер отправляет их сам раз
              в 5 минут, здесь можно проверить вручную.
            </p>
            <div className="mt-3">
              <ReminderRun />
            </div>
          </Card>

          <Card className="p-5 text-[12px] leading-relaxed text-muted">
            <p className="font-medium text-ink">Запуск воркера</p>
            <p className="mt-1">В отдельном терминале проекта:</p>
            <code className="mt-2 block rounded-lg bg-surface-sunken px-3 py-2 font-mono text-[11.5px] text-ink">npm run bot</code>
            <p className="mt-2">Бот работает long polling — белый IP и webhook не нужны.</p>
          </Card>
        </div>
      </div>

      <Card className="mt-4">
        <div className="flex flex-wrap items-end justify-between gap-2 p-5 pb-3">
          <div>
            <h2 className="text-[15px] font-semibold">Мастера в MAX</h2>
            <p className="text-[12.5px] text-muted">
              Привязано {linkedMasters} из {masters.length}: мастер сканирует QR и отмечает работы, видит приём и зарплату
            </p>
          </div>
          <Badge tone={masters.length > 0 && linkedMasters === masters.length ? "green" : "slate"}>
            {linkedMasters} / {masters.length}
          </Badge>
        </div>
        {masters.length === 0 ? (
          <Empty title="Мастеров нет" hint="Добавьте сотрудника с ролью «мастер» в Настройках → Команда." />
        ) : (
          <Table>
            <THead>
              <tr><th>Мастер</th><th>MAX ID</th><th>Статус</th><th /></tr>
            </THead>
            <TBody>
              {masters.map((m) => (
                <Row key={m.id}>
                  <td className="text-[12.5px] font-medium">
                    {m.name}
                    {m.active ? null : <span className="ml-1.5 text-[11px] text-muted">неактивен</span>}
                  </td>
                  <td className="font-mono text-[11.5px] text-muted">{m.max_id || "—"}</td>
                  <td>
                    {m.max_id ? <Badge tone="green">привязан</Badge> : <Badge tone="slate">не привязан</Badge>}
                  </td>
                  <td className="text-right">
                    {isAdmin ? (
                      <div className="flex justify-end">
                        <StaffMaxLink userId={m.id} maxId={m.max_id} />
                      </div>
                    ) : null}
                  </td>
                </Row>
              ))}
            </TBody>
          </Table>
        )}
        <p className="px-5 pb-5 pt-2 text-[11px] leading-relaxed text-muted">
          Код живёт 15 минут. Мастер открывает ссылку или отправляет боту {""}
          <span className="font-mono">staff-КОД</span>, подтверждает «✅ Да, это я» — и в меню появляются
          «🧰 Мои работы», «📅 Мой приём» и «💰 Зарплата». О новой записи, переносе и отмене бот сообщит мастеру сам.
        </p>
      </Card>

      <div className="mt-4 grid gap-4 grid-cols-1 lg:grid-cols-2">
        <Card>
          <div className="flex flex-wrap items-end justify-between gap-2 p-5 pb-3">
            <div>
              <h2 className="text-[15px] font-semibold">Привязанные клиенты</h2>
              <p className="text-[12.5px] text-muted">Телефон ↔ MAX user_id</p>
            </div>
            {isAdmin ? <ManualLink /> : null}
          </div>
          {links.length === 0 ? (
            <Empty title="Пока никого нет" hint="Клиент пишет боту и указывает телефон — привязка появится сама." />
          ) : (
            <Table>
              <THead>
                <tr><th>Клиент</th><th>Телефон</th><th>MAX ID</th><th /></tr>
              </THead>
              <TBody>
                {links.map((l) => (
                  <Row key={l.id}>
                    <td className="text-[12.5px] font-medium">{l.client_name || l.name || "—"}</td>
                    <td className="text-[12.5px] text-muted">{fmtPhone(l.phone)}</td>
                    <td className="font-mono text-[11.5px] text-muted">{l.max_user_id}</td>
                    <td className="text-right">
                      <div className="flex justify-end">
                        <TestSend userId={l.max_user_id} />
                        {isAdmin ? <Unlink id={l.id} /> : null}
                      </div>
                    </td>
                  </Row>
                ))}
              </TBody>
            </Table>
          )}
        </Card>

        <Card>
          <div className="p-5 pb-2">
            <h2 className="text-[15px] font-semibold">Последние сообщения</h2>
            <p className="text-[12.5px] text-muted">Живой журнал диалога</p>
          </div>
          <div className="max-h-[420px] space-y-2 overflow-y-auto p-5 pt-2 scrollbar-thin">
            {messages.length === 0 ? (
              <p className="text-[12.5px] text-muted">Сообщений пока нет.</p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={m.direction === "in" ? "" : "text-right"}>
                  <div
                    className={
                      "inline-block max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2 text-left text-[12px] " +
                      (m.direction === "in" ? "bg-surface-sunken" : "bg-brand-soft text-brand-active")
                    }
                  >
                    {m.text}
                  </div>
                  <p className="mt-0.5 text-[10px] text-muted">
                    {fmtDateTime(m.created_at)} · {m.direction === "in" ? "клиент" : "бот"}
                  </p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
