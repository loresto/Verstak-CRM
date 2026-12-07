import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, users } from "@/lib/db";
import { auditTail } from "@/lib/queries";
import { currentUser } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Avatar } from "@/components/ui/avatar";
import { AddUserDialog, EditUserDialog, UserActions } from "@/components/settings/team";
import { StaffMaxLink } from "@/components/settings/staff-max-link";
import { AiTestButton } from "@/components/settings/ai-test";
import { LanAddresses } from "@/components/settings/lan-access";
import { ROLES } from "@/lib/constants";
import { fmtPhone, money } from "@/lib/utils";
import { fmtDateTime } from "@/lib/date";
import {
  changeMyPassword,
  signOutEverywhere,
  saveAI,
  saveBotExtras,
  saveHours,
  saveOrg,
  savePay,
  savePrint,
  savePublic,
  saveRequisites,
  saveServiceLimits,
} from "./actions";
import { lanUrls, portFromHost } from "@/lib/lan";
import { printAgentOnline } from "@/lib/print";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

// Четыре группы вместо восьми свалок: старые ссылки ?tab=... продолжают работать.
const TABS = [
  { key: "service", label: "Сервис" },
  { key: "money", label: "Деньги и документы" },
  { key: "people", label: "Люди и доступ" },
  { key: "audit", label: "Журнал" },
];

const TAB_ALIASES: Record<string, string> = {
  general: "service",
  requisites: "money",
  team: "people",
  ai: "people",
  botplus: "people",
  security: "people",
};

const MASTER_TABS = [
  { key: "profile", label: "Мой профиль" },
  { key: "security", label: "Смена пароля" },
];

const MESSAGES: Record<string, string> = {
  org: "Данные организации сохранены",
  hours: "График работы обновлён",
  ai: "Настройки ИИ сохранены",
  password: "Пароль изменён",
  req: "Реквизиты организации сохранены",
  print: "Принтер сохранён — агент подхватит его со следующего задания",
  public: "Онлайн-запись и ссылки клиентам сохранены",
  pay: "Оплата по СБП сохранена",
  limits: "Посты и пороги ТО сохранены",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const me = await currentUser();
  if (!me) redirect("/login");
  const isAdmin = me.role === "admin";
  const rawTab = sp.tab || "service";
  const tab = isAdmin ? TAB_ALIASES[rawTab] || rawTab : rawTab === "security" ? "security" : "profile";
  const tabs = isAdmin ? TABS : MASTER_TABS;
  const s = readSettings();
  const team = db.select().from(users).all();
  const host = (await headers()).get("host");
  const lan = isAdmin ? await lanUrls(portFromHost(host)) : [];
  const agentOnline = isAdmin ? printAgentOnline() : false;
  const audit = tab === "audit" ? auditTail(60) : [];

  const errorText =
    sp.error === "password"
      ? "Текущий пароль неверный"
      : sp.error === "short"
        ? "Новый пароль слишком короткий"
        : sp.error === "rights"
          ? "Недостаточно прав"
          : sp.error === "url"
            ? "Публичный адрес должен начинаться с http:// или https://"
            : sp.error === "paylink"
              ? "Платёжная ссылка должна начинаться с http:// или https://"
              : null;

  return (
    <div>
      <PageHeader
        title={isAdmin ? "Настройки" : "Мой профиль"}
        subtitle={isAdmin ? "Организация, команда, ИИ и журнал действий" : "Ваши данные и смена пароля"}
      />

      {sp.saved && MESSAGES[sp.saved] ? (
        <p className="mb-4 rounded-xl bg-success-soft px-4 py-2.5 text-[12.5px] text-success">
          {MESSAGES[sp.saved]}
        </p>
      ) : null}
      {errorText ? (
        <p className="mb-4 rounded-xl bg-danger-soft px-4 py-2.5 text-[12.5px] text-danger">{errorText}</p>
      ) : null}

      <div className="mb-4 flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/settings?tab=${t.key}`}
            className={cn(
              "inline-flex h-8 items-center rounded-lg px-3 text-[12.5px] transition-colors",
              tab === t.key
                ? "bg-brand text-white shadow-sm"
                : "border border-line bg-surface text-muted hover:text-ink"
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "profile" ? (
        <div className="grid max-w-2xl gap-4">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Avatar name={me.name} size={44} />
              <div>
                <p className="text-[15px] font-semibold">{me.name}</p>
                <p className="text-[12.5px] text-muted">{ROLES[me.role] || me.role} · логин {me.login}</p>
              </div>
            </div>
            <dl className="mt-4 space-y-2 text-[13px]">
              <div className="flex justify-between border-b border-line pb-2">
                <dt className="text-muted">Роль</dt>
                <dd>{ROLES[me.role] || me.role}</dd>
              </div>
              <div className="flex justify-between border-b border-line pb-2">
                <dt className="text-muted">Логин</dt>
                <dd className="font-mono">{me.login}</dd>
              </div>
            </dl>
            <p className="mt-4 rounded-lg bg-surface-hover px-3 py-2 text-[12px] text-muted">
              Имя, телефон и процент зарплаты меняет администратор в разделе «Команда».
            </p>
          </Card>
        </div>
      ) : null}

      {tab === "service" ? (
        <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Организация</h2>
            <p className="text-[12.5px] text-muted">Печатается в шапке актов, счетов и договоров</p>
            <form action={saveOrg} className="mt-4 space-y-4">
              <Field label="Краткое название" hint="Показывается в интерфейсе и боте">
                <Input name="org_name" defaultValue={s.org_name} required />
              </Field>
              <Field label="Полное наименование" hint="Как в документах: ООО «...» или ИП ...">
                <Input name="org_full_name" defaultValue={s.org_full_name} placeholder="Общество с ограниченной ответственностью «Мотор»" />
              </Field>
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                <Field label="Телефон">
                  <Input name="org_phone" defaultValue={fmtPhone(s.org_phone)} placeholder="+7 900 000-00-00" />
                </Field>
                <Field label="E-mail">
                  <Input name="org_email" type="email" defaultValue={s.org_email} placeholder="service@example.ru" />
                </Field>
              </div>
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                <Field label="Город" hint="Для строки места составления документа">
                  <Input name="org_city" defaultValue={s.org_city} placeholder="Москва" />
                </Field>
                <Field label="Сайт">
                  <Input name="org_site" defaultValue={s.org_site} placeholder="example.ru" />
                </Field>
              </div>
              <Field label="Фактический адрес">
                <Input name="org_address" defaultValue={s.org_address} placeholder="г. Москва, ул. ..." />
              </Field>
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                <Field label="Руководитель">
                  <Input name="org_director" defaultValue={s.org_director} placeholder="Иванов Иван Иванович" />
                </Field>
                <Field label="Должность руководителя">
                  <Input name="org_director_position" defaultValue={s.org_director_position} placeholder="Директор" />
                </Field>
              </div>
              <Button type="submit" disabled={!isAdmin}>{isAdmin ? "Сохранить" : "Только администратор"}</Button>
            </form>
          </Card>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">График работы</h2>
            <p className="text-[12.5px] text-muted">Влияет на календарь записей и ответы бота</p>
            <form action={saveHours} className="mt-4 space-y-4">
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                <Field label="Начало">
                  <Input type="time" name="work_start" defaultValue={s.work_start} />
                </Field>
                <Field label="Конец">
                  <Input type="time" name="work_end" defaultValue={s.work_end} />
                </Field>
                <Field label="Шаг сетки, мин">
                  <Input type="number" name="slot_min" min={15} step={15} defaultValue={s.slot_min} />
                </Field>
                <Field label="Длительность по умолчанию, мин">
                  <Input type="number" name="default_duration" min={15} step={15} defaultValue={s.default_duration} />
                </Field>
              </div>
              <Button type="submit" disabled={!isAdmin}>{isAdmin ? "Сохранить" : "Только администратор"}</Button>
            </form>
          </Card>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Посты и пороги ТО</h2>
            <p className="text-[12.5px] text-muted">
              Сколько постов учитывать в записях и когда напоминать клиенту о следующем ТО.
            </p>
            <form action={saveServiceLimits} className="mt-4 space-y-4">
              <Field label="Посты сервиса" hint="Номера через запятую: 1,2. Фантомные посты из записи пропадут.">
                <Input name="posts" defaultValue={s.posts} placeholder="1,2" />
              </Field>
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                <Field label="ТО через, км">
                  <Input name="maint_km" type="number" min={1000} step={1000} defaultValue={s.maint_km} />
                </Field>
                <Field label="ТО через, месяцев">
                  <Input name="maint_months" type="number" min={1} max={60} defaultValue={s.maint_months} />
                </Field>
              </div>
              <Field
                label="Скидка без администратора, %"
                hint="Больше лимита скидку может поставить только администратор. 0 — скидки согласуются всегда"
              >
                <Input
                  name="max_discount_pct"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={s.max_discount_pct}
                />
              </Field>
              <Button type="submit" disabled={!isAdmin}>{isAdmin ? "Сохранить" : "Только администратор"}</Button>
            </form>
          </Card>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Онлайн-запись и кабинет</h2>
            <p className="text-[12.5px] text-muted">
              Публичная страница записи и личный кабинет клиента со ссылкой /my
            </p>
            <form action={savePublic} className="mt-4 space-y-4">
              <Field
                label="Публичный адрес CRM"
                hint="Нужен для ссылок клиентам: https://crm.example.ru. Без него ссылки не уходят в MAX"
              >
                <Input name="public_url" defaultValue={s.public_url} placeholder="https://crm.example.ru" />
              </Field>
              <Field
                label="Карточка в Яндекс Картах"
                hint="Ссылка на организацию в Яндекс Бизнесе — попадёт на страницу записи"
              >
                <Input name="org_maps_url" defaultValue={s.org_maps_url} placeholder="https://yandex.ru/maps/org/..." />
              </Field>
              <Field label="Онлайн-запись с сайта">
                <Select name="online_booking" defaultValue={s.online_booking}>
                  <option value="1">Включена</option>
                  <option value="0">Выключена</option>
                </Select>
              </Field>
              <Button type="submit" disabled={!isAdmin}>
                {isAdmin ? "Сохранить" : "Только администратор"}
              </Button>
            </form>
            <div className="mt-3 space-y-1.5 text-[11.5px] leading-relaxed text-muted">
              <p>
                Страница записи:{" "}
                {s.public_url ? (
                  <a
                    href={`${s.public_url}/book`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="focus-ring rounded text-ink hover:underline"
                  >
                    {s.public_url}/book
                  </a>
                ) : (
                  <span className="text-ink">адрес не задан</span>
                )}
              </p>
              <p>
                Для Яндекс Карт добавьте этот адрес как сайт организации в Яндекс Бизнесе — в
                карточке появится переход на запись. Кнопку «Записаться онлайн» Яндекс даёт только
                сервисам-партнёрам (YClients, DIKIDI и др.) или по API для сетей от 300 организаций.
              </p>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-2">
            <h2 className="text-[15px] font-semibold">Оплата по СБП (Ozon Банк)</h2>
            <p className="text-[12.5px] text-muted">
              Номер и платёжная ссылка банка используются в MAX и в документах. QR-код в актах и
              счетах включается галочкой ниже.
            </p>
            <form action={savePay} className="mt-4 space-y-4">
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                <Field label="Номер для СБП">
                  <Input name="pay_sbp_phone" defaultValue={fmtPhone(s.pay_sbp_phone)} placeholder="+7 922 000-00-00" />
                </Field>
                <Field label="Банк получателя">
                  <Input name="pay_sbp_bank" defaultValue={s.pay_sbp_bank} placeholder="Ozon Банк" />
                </Field>
              </div>
              <Field
                label="Платёжная ссылка из кабинета Ozon Банка"
                hint="Метка {сумма} заменяется суммой наряда: в MAX придёт кнопка «Оплатить N ₽», QR в документе будет с суммой"
              >
                <Input
                  name="pay_sbp_link"
                  defaultValue={s.pay_sbp_link}
                  placeholder="https://pay.ozon.ru/...?sum={сумма}"
                />
              </Field>
              <div className="flex flex-wrap gap-4 text-[12.5px]">
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="pay_qr_docs" defaultChecked={s.pay_qr_docs === "1"} />
                  Печатать QR в документах
                </label>
              </div>
              <Button type="submit" disabled={!isAdmin}>
                {isAdmin ? "Сохранить" : "Только администратор"}
              </Button>
              <p className="text-[11.5px] leading-relaxed text-muted">
                {s.pay_sbp_link
                  ? "Кнопка в MAX ведёт на платёжную ссылку банка с суммой наряда."
                  : "Пока ссылки нет, клиенту приходит номер для перевода по СБП, а QR (если включён) содержит этот номер."}
              </p>
            </form>
          </Card>

          <Card className="p-5 lg:col-span-2">
            <h2 className="text-[15px] font-semibold">С телефона и печать</h2>
            <p className="text-[12.5px] text-muted">
              Телефон и этот компьютер должны быть в одной Wi-Fi сети. Мастер входит своим логином.
              Кнопка «Печать» на телефоне ставит документ в очередь, а принтер запускает агент на компьютере.
            </p>

            <div className="mt-4 grid gap-4 grid-cols-1 lg:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[12px] font-medium tracking-wide text-muted">Адрес CRM для телефона</p>
                <LanAddresses urls={lan} />
                <p className="mt-2 text-[11px] text-muted">
                  Если страница не открывается — разрешите приложению Node.js доступ в брандмауэре Windows
                  для частных сетей.
                </p>
              </div>

              <div>
                <form action={savePrint} className="space-y-4">
                  <Field
                    label="Принтер на компьютере"
                    hint="Можно оставить пустым — агент возьмёт принтер Windows по умолчанию."
                  >
                    <Input name="print_printer" defaultValue={s.print_printer} placeholder="Canon MF4400 Series UFRII LT" />
                  </Field>
                  <Field
                    label="Принтер для актов А4"
                    hint="Необязательно: если акты и чеки печатаются на разных принтерах. Пусто — общий принтер выше."
                  >
                    <Input name="print_printer_a4" defaultValue={s.print_printer_a4} placeholder="HP LaserJet M404" />
                  </Field>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" disabled={!isAdmin}>{isAdmin ? "Сохранить" : "Только администратор"}</Button>
                    <Badge tone={agentOnline ? "green" : "slate"}>
                      {agentOnline ? "Агент на связи" : "Агент не запущен"}
                    </Badge>
                  </div>
                </form>
                <p className="mt-3 text-[11px] text-muted">
                  {agentOnline
                    ? "Задания печатаются сразу после кнопки «Печать» на телефоне."
                    : "Запустите на компьютере файл start.cmd из папки print-agent — задания из очереди напечатаются сами."}
                </p>
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === "money" ? (
        <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Юридические данные</h2>
            <p className="text-[12.5px] text-muted">Печатаются в актах, счетах и договорах по ГОСТ</p>
            <form action={saveRequisites} className="mt-4 space-y-4">
              <Field label="Юридический адрес">
                <Input name="org_legal_address" defaultValue={s.org_legal_address} placeholder="Индекс, город, улица, дом" />
              </Field>
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                <Field label="ИНН">
                  <Input name="org_inn" defaultValue={s.org_inn} inputMode="numeric" maxLength={12} />
                </Field>
                <Field label="КПП">
                  <Input name="org_kpp" defaultValue={s.org_kpp} inputMode="numeric" maxLength={9} />
                </Field>
                <Field label="ОГРН">
                  <Input name="org_ogrn" defaultValue={s.org_ogrn} inputMode="numeric" maxLength={15} />
                </Field>
                <Field label="ОГРНИП">
                  <Input name="org_ogrnip" defaultValue={s.org_ogrnip} inputMode="numeric" maxLength={15} />
                </Field>
                <Field label="ОКПО">
                  <Input name="org_okpo" defaultValue={s.org_okpo} inputMode="numeric" maxLength={10} />
                </Field>
                <Field label="Налоговый режим" hint="Например: НДС не облагается">
                  <Input name="org_tax_note" defaultValue={s.org_tax_note} placeholder="НДС не облагается" />
                </Field>
              </div>

              <div className="border-t border-line pt-4">
                <p className="mb-3 text-[12.5px] font-medium">Банковские реквизиты</p>
                <div className="space-y-4">
                  <Field label="Банк">
                    <Input name="org_bank" defaultValue={s.org_bank} placeholder="ПАО Сбербанк" />
                  </Field>
                  <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                    <Field label="БИК">
                      <Input name="org_bik" defaultValue={s.org_bik} inputMode="numeric" maxLength={9} />
                    </Field>
                    <Field label="Расчётный счёт">
                      <Input name="org_account" defaultValue={s.org_account} inputMode="numeric" maxLength={20} />
                    </Field>
                    <Field label="Корр. счёт">
                      <Input name="org_corr_account" defaultValue={s.org_corr_account} inputMode="numeric" maxLength={20} />
                    </Field>
                  </div>
                </div>
              </div>
              <Button type="submit" disabled={!isAdmin}>{isAdmin ? "Сохранить реквизиты" : "Только администратор"}</Button>
            </form>
          </Card>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Как это выглядит в документах</h2>
            <div className="mt-3 rounded-xl border border-line bg-surface-hover p-4 font-serif text-[11.5px] leading-relaxed text-ink">
              <p className="font-bold">{s.org_full_name || s.org_name}</p>
              <p>{s.org_legal_address || s.org_address || "Юридический адрес не заполнен"}</p>
              <p>
                {[s.org_inn ? `ИНН ${s.org_inn}` : "", s.org_kpp ? `КПП ${s.org_kpp}` : "", s.org_ogrn ? `ОГРН ${s.org_ogrn}` : ""]
                  .filter(Boolean)
                  .join(", ") || "ИНН / КПП / ОГРН"}
              </p>
              <p>{[s.org_phone ? `тел.: ${fmtPhone(s.org_phone)}` : "", s.org_email].filter(Boolean).join(", ")}</p>
              <p className="mt-3 text-center font-bold uppercase">Акт выполненных работ</p>
              <p className="text-center">№ АКТ-2026-0001 от {new Date().toLocaleDateString("ru-RU")}</p>
              <p className="mt-2 text-[10.5px] text-ink">
                {[s.org_city ? `г. ${s.org_city}` : "", s.org_director_position, s.org_director].filter(Boolean).join(" · ")}
              </p>
            </div>
            <p className="mt-3 text-[11.5px] text-muted">
              Поля можно заполнять постепенно — пустые строки в бланк не попадут.
            </p>
          </Card>
        </div>
      ) : null}

      {tab === "people" ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
            <div>
              <h2 className="text-[15px] font-semibold">Сотрудники</h2>
              <p className="text-[12.5px] text-muted">Мастера видят календарь и свои наряды; администраторы — всё</p>
            </div>
            {isAdmin ? <AddUserDialog /> : null}
          </div>
          <Table>
            <THead>
              <tr>
                <th>Сотрудник</th>
                <th>Логин</th>
                <th>Роль</th>
                <th>Зарплата</th>
                <th>Телефон</th>
                <th>MAX</th>
                <th>Статус</th>
                <th />
              </tr>
            </THead>
            <TBody>
              {team.map((u) => (
                <Row key={u.id}>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={u.name} color={u.color} size={30} />
                      <div>
                        <p className="text-[13px] font-medium">{u.name}</p>
                        <p className="text-[11px] text-muted">с {fmtDateTime(u.createdAt).slice(0, 10)}</p>
                      </div>
                    </div>
                  </td>
                  <td className="font-mono text-[12px]">{u.login}</td>
                  <td><Badge tone={u.role === "admin" ? "violet" : "blue"}>{ROLES[u.role]}</Badge></td>
                  <td className="whitespace-nowrap text-[12.5px]">
                    {u.role === "master" ? (
                      <span className={u.payPercent > 0 ? "font-medium" : "text-muted"}>
                        {u.payPercent > 0 ? `${u.payPercent}%` : "не задан %"}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="text-[12.5px] text-muted">{u.phone ? fmtPhone(u.phone) : "—"}</td>
                  <td>
                    {isAdmin ? (
                      <StaffMaxLink userId={u.id} maxId={u.maxId ?? null} />
                    ) : u.maxId ? (
                      <span className="whitespace-nowrap text-[11.5px] text-success">MAX ✓</span>
                    ) : (
                      <span className="text-[11.5px] text-muted">—</span>
                    )}
                  </td>
                  <td><Badge tone={u.active ? "green" : "slate"}>{u.active ? "активен" : "отключён"}</Badge></td>
                  <td>
                    {isAdmin ? (
                      u.id === me.id ? (
                        <div className="flex justify-end"><EditUserDialog user={{ ...u, role: u.role as "admin" | "manager" | "master" }} /></div>
                      ) : (
                        <UserActions user={{ ...u, role: u.role as "admin" | "manager" | "master" }} />
                      )
                    ) : null}
                  </td>
                </Row>
              ))}
            </TBody>
          </Table>
        </Card>
      ) : null}

      {tab === "people" ? (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Модель ИИ</h2>
            <p className="text-[12.5px] text-muted">
              Любой OpenAI-совместимый сервер: локальная Ollama, OpenRouter, VPS. Для Ollama ключ может быть любым.
            </p>
            <form action={saveAI} className="mt-4 space-y-4">
              <Field label="Адрес API (base URL)">
                <Input name="ai_base_url" defaultValue={s.ai_base_url} placeholder="http://127.0.0.1:11434/v1" />
              </Field>
              <Field label="Модель">
                <Input name="ai_model" defaultValue={s.ai_model} placeholder="gemma4:e2b" />
              </Field>
              <Field label="API-ключ" hint="Оставьте пустым, чтобы не менять">
                <Input name="ai_key" type="password" placeholder="••••••••" autoComplete="off" />
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={!isAdmin}>Сохранить</Button>
                <AiTestButton />
              </div>
            </form>
          </Card>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">MAX-бот</h2>
            <p className="text-[12.5px] text-muted">Токен и включение — на странице «MAX-бот»</p>
            <div className="mt-4 space-y-2 text-[12.5px]">
              <p className="flex justify-between"><span className="text-muted">Статус</span><Badge tone={s.bot_enabled === "1" ? "green" : "slate"}>{s.bot_enabled === "1" ? "включён" : "выключен"}</Badge></p>
              <p className="flex justify-between"><span className="text-muted">Токен</span><span>{s.bot_token ? "задан" : "нет"}</span></p>
              <p className="flex justify-between"><span className="text-muted">Персона</span><span className="max-w-[220px] truncate text-right">{s.bot_persona.slice(0, 60)}…</span></p>
            </div>
            <Button asChild variant="secondary" size="sm" className="mt-4">
              <Link href="/bot">Открыть MAX-бот</Link>
            </Button>
          </Card>
        </div>
      ) : null}

      {tab === "people" ? (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Админы бота и отзывы</h2>
            <p className="text-[12.5px] text-muted">
              Кому доступны админ-сводки в MAX и куда вести клиента за отзывом после хорошей оценки.
            </p>
            <form action={saveBotExtras} className="mt-4 space-y-4">
              <Field label="MAX ID администраторов" hint="Через запятую, если админов несколько">
                <Input name="bot_admin_max_ids" defaultValue={s.bot_admin_max_ids} placeholder="116173621, 123456789" />
              </Field>
              <Field label="Ссылка на отзывы" hint="Яндекс Карты, 2ГИС — показывается после оценки 4–5">
                <Input name="review_url" defaultValue={s.review_url} placeholder="https://yandex.ru/maps/org/..." />
              </Field>
              <div className="flex flex-wrap gap-4 text-[12.5px]">
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="digest_morning" defaultChecked={s.digest_morning !== "0"} />
                  Утренняя сводка
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="digest_weekly" defaultChecked={s.digest_weekly !== "0"} />
                  Итоги недели (пн)
                </label>
              </div>
              <div className="rounded-lg bg-surface-sunken px-3 py-2 text-[11.5px] text-muted">
                Ник бота для QR: <span className="font-mono">{s.bot_username || "ещё не определён"}</span>
                {s.bot_username ? (
                  <>
                    {" · "}
                    <a className="text-brand hover:underline" href={`https://max.ru/${s.bot_username}`} target="_blank" rel="noreferrer">
                      открыть в MAX
                    </a>
                  </>
                ) : null}
              </div>
              <Button type="submit">Сохранить</Button>
            </form>
          </Card>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">QR на онлайн-запись</h2>
            <p className="text-[12.5px] text-muted">
              Наклейка на стойке: клиент сканирует и записывается сам, без звонка.
            </p>
            {s.public_url ? (
              <div className="mt-3 text-center">
                <img src={`/api/qr/book`} alt="QR онлайн-записи" width={180} height={180} className="mx-auto size-[180px]" />
                <p className="mt-2 break-all text-[11px] text-muted">{s.public_url.replace(/\/$/, "")}/book</p>
              </div>
            ) : (
              <p className="mt-3 text-[12px] text-muted">
                Сначала задайте «Публичный адрес» на вкладке «Организация» — QR строится из него.
              </p>
            )}
          </Card>
        </div>
      ) : null}

      {tab === "security" || tab === "people" ? (
        <Card className="mt-4 max-w-lg p-5">
          <h2 className="text-[15px] font-semibold">Смена пароля</h2>
          <p className="text-[12.5px] text-muted">Пароль хранится в виде bcrypt-хэша</p>
          <form action={changeMyPassword} className="mt-4 space-y-4">
            <Field label="Текущий пароль">
              <Input name="current" type="password" required autoComplete="current-password" />
            </Field>
            <Field label="Новый пароль">
              <Input name="next" type="password" required minLength={8} autoComplete="new-password" />
            </Field>
            <Button type="submit">Изменить пароль</Button>
          </form>
          <form action={signOutEverywhere} className="mt-6 border-t border-line pt-4">
            <p className="mb-3 text-[12.5px] text-muted">
              Если пароль мог узнать кто-то ещё — завершите все входы, включая этот.
            </p>
            <Button type="submit" variant="secondary">
              Выйти на всех устройствах
            </Button>
          </form>
        </Card>
      ) : null}

      {tab === "audit" ? (
        <Card>
          <div className="p-5 pb-3">
            <h2 className="text-[15px] font-semibold">Журнал действий</h2>
            <p className="text-[12.5px] text-muted">Кто и что менял в системе</p>
          </div>
          <Table>
            <THead>
              <tr>
                <th>Время</th>
                <th>Сотрудник</th>
                <th>Действие</th>
                <th>Объект</th>
              </tr>
            </THead>
            <TBody>
              {audit.map((a) => (
                <Row key={a.id}>
                  <td className="whitespace-nowrap text-[12px] text-muted">{a.created_at}</td>
                  <td className="text-[12.5px]">{a.user_name || "—"}</td>
                  <td className="font-mono text-[11.5px]">{a.action}</td>
                  <td className="text-[12px] text-muted">
                    {a.entity || "—"} {a.entity_id ? `#${a.entity_id}` : ""}
                  </td>
                </Row>
              ))}
              {audit.length === 0 ? (
                <Row><td colSpan={4} className="py-6 text-center text-[12.5px] text-muted">Записей нет</td></Row>
              ) : null}
            </TBody>
          </Table>
        </Card>
      ) : null}

      {isAdmin ? (
        <p className="mt-5 text-[11.5px] text-muted">
          Данные хранятся в SQLite: <span className="font-mono">data/crm3.db</span> · резервная копия — просто скопируйте файл.
        </p>
      ) : null}
    </div>
  );
}
