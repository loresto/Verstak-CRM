import { redirect } from "next/navigation";
import { Bot, Database, HardDriveDownload, Printer, TimerReset } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { botWorkerOnline } from "@/lib/bot/status";
import { printAgentOnline } from "@/lib/print";
import { listBackups, maybeDailyBackup } from "@/lib/backup";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Empty } from "@/components/empty";
import { StartBotButton } from "@/components/bot/start-bot-button";
import { PrintAgentButton } from "@/components/documents/print-agent-button";
import { BackupNowButton } from "@/components/services/backup-now";
import { RestoreBackupButton } from "@/components/services/restore-backup";
import { fmtDateTime } from "@/lib/date";

export const dynamic = "force-dynamic";

function size(bytes: number) {
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

export default async function ServicesPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "admin") redirect("/work");

  const s = readSettings([
    "bot_last_poll",
    "bot_started",
    "backup_last",
    "backup_keep_days",
    "backup_download_last",
  ]);
  const bot = botWorkerOnline(s.bot_last_poll);
  const print = printAgentOnline();
  // Ежедневная копия не должна зависеть от запущенного бота: делаем при первом заходе за день.
  await maybeDailyBackup();
  const backups = listBackups().slice(0, 12);
  const downloadedAt = s.backup_download_last
    ? new Date(`${s.backup_download_last}T12:00`).getTime()
    : 0;
  const staleDays = downloadedAt ? Math.floor((Date.now() - downloadedAt) / 86_400_000) : null;

  return (
    <div>
      <PageHeader title="Службы" subtitle="Бот, печать и резервные копии базы — чтобы ничего не останавливалось незаметно" />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bot className="size-4 text-muted" />
              <h2 className="text-[14px] font-semibold">MAX-бот</h2>
            </div>
            <Badge tone={bot ? "green" : "slate"}>{bot ? "работает" : "не запущен"}</Badge>
          </div>
          <p className="mt-2 text-[12px] text-muted">
            {s.bot_last_poll ? `Последний опрос: ${fmtDateTime(s.bot_last_poll)}` : "Опросов ещё не было"}
            {s.bot_started ? ` · запуск: ${fmtDateTime(s.bot_started)}` : ""}
          </p>
          <div className="mt-3">
            <StartBotButton online={bot} />
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Printer className="size-4 text-muted" />
              <h2 className="text-[14px] font-semibold">Агент печати</h2>
            </div>
            <Badge tone={print ? "green" : "slate"}>{print ? "на связи" : "не запущен"}</Badge>
          </div>
          <p className="mt-2 text-[12px] text-muted">
            Печатает документы на принтере этого компьютера. Если он не запущен, задания копятся в очереди.
          </p>
          <div className="mt-3">
            <PrintAgentButton online={print} />
          </div>
        </Card>
      </div>

      <Card className="mb-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-[14px] font-semibold">
              <Database className="size-4 text-muted" /> Резервные копии
            </h2>
            <p className="mt-1 text-[12px] text-muted">
              Копия создаётся автоматически раз в день и вручную этой кнопкой. Храним {s.backup_keep_days || "30"} дней в папке{" "}
              <span className="font-mono">data/backups</span>.
            </p>
          </div>
          <BackupNowButton />
        </div>

        {!downloadedAt || (staleDays ?? 0) >= 7 ? (
          <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-[12px] text-warning">
            {downloadedAt
              ? `Последняя скачанная копия — ${staleDays} дн. назад.`
              : "Копия ещё ни разу не скачана."}{" "}
            Скачайте файл и сохраните на другом носителе: копии в data/backups лежат на том же
            диске, что и база.
          </p>
        ) : (
          <p className="mt-3 text-[11.5px] text-muted">
            Последнее скачивание: {s.backup_download_last} — копия уже унесена с этого диска.
          </p>
        )}

        <div className="mt-4">
          {backups.length ? (
            <div className="overflow-auto">
              <Table>
                <THead>
                  <tr>
                    <th>Файл</th>
                    <th>Размер</th>
                    <th>Создана</th>
                    <th />
                  </tr>
                </THead>
                <TBody>
                  {backups.map((b) => (
                    <Row key={b.name}>
                      <td className="font-mono text-[11.5px]">{b.name}</td>
                      <td className="whitespace-nowrap text-[12px] text-muted">{size(b.size)}</td>
                      <td className="whitespace-nowrap text-[12px] text-muted">{fmtDateTime(b.createdAt.slice(0, 19).replace("T", " "))}</td>
                      <td className="whitespace-nowrap text-right">
                        <a
                          href={`/api/backups/${encodeURIComponent(b.name)}`}
                          className="mr-3 inline-flex items-center gap-1 text-[12px] text-brand hover:underline"
                        >
                          <HardDriveDownload className="size-3.5" /> Скачать
                        </a>
                        <RestoreBackupButton
                          name={b.name}
                          createdAt={fmtDateTime(b.createdAt.slice(0, 19).replace("T", " "))}
                        />
                      </td>
                    </Row>
                  ))}
                </TBody>
              </Table>
            </div>
          ) : (
            <Empty title="Копий пока нет" hint="Нажмите «Сделать копию» — файл появится в списке." />
          )}
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="flex items-center gap-2 text-[14px] font-semibold">
          <TimerReset className="size-4 text-muted" /> Автозапуск после перезагрузки
        </h2>
        <p className="mt-2 text-[12.5px] text-muted">
          Чтобы CRM, бот и печать поднимались сами, один раз зарегистрируйте задачи в Планировщике Windows:
        </p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-[12.5px] text-muted">
          <li>Откройте PowerShell от имени администратора.</li>
          <li>
            Выполните <span className="font-mono">scripts\win\install-autostart.ps1</span> из папки проекта.
          </li>
          <li>Проверьте задачу «CRM 3.0» в Планировщике: триггер «При входе в систему», действие — запуск CRM.</li>
        </ol>
        <p className="mt-2 text-[11.5px] text-muted-soft">
          Скрипт только регистрирует задачи и ничего не удаляет; остановить автозапуск можно в Планировщике Windows.
        </p>
      </Card>
    </div>
  );
}
