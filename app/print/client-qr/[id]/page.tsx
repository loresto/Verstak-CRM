import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { ensureClientToken } from "@/lib/cabinet";
import { resolveBotUsername } from "@/lib/bot/profile";
import { fmtPhone } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PrintClientQr } from "@/components/clients/print-qr";

export const dynamic = "force-dynamic";

/**
 * Карточка-наклейка: клиент наводит камеру на QR и попадает в бота MAX
 * уже привязанным к своей карточке (payload cl_<токен кабинета>).
 */
export default async function ClientQrPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();

  const client = sqlite
    .prepare(
      `SELECT c.id, c.name, c.phone,
              (SELECT group_concat(v.plate, ', ') FROM vehicles v WHERE v.client_id = c.id) plates
       FROM clients c WHERE c.id = ?`
    )
    .get(id) as { id: number; name: string; phone: string; plates: string | null } | undefined;
  if (!client) notFound();

  const s = readSettings(["org_name", "org_phone", "public_url"]);
  const token = ensureClientToken(client.id);
  const username = await resolveBotUsername();
  const link = username ? `https://max.ru/${username}?start=cl_${token}` : "";
  const qr = link
    ? await QRCode.toDataURL(link, { margin: 1, width: 520, errorCorrectionLevel: "M" })
    : "";

  return (
    <div className="min-h-screen bg-surface-sunken p-4 print:bg-surface print:p-0">
      <div className="mx-auto mb-4 flex max-w-[360px] items-center justify-between print:hidden">
        <Button asChild variant="ghost" size="sm">
          <Link href={`/clients/${client.id}`}>← Назад</Link>
        </Button>
        <PrintClientQr />
      </div>

      <div className="mx-auto w-full max-w-[360px] rounded-xl2 border border-line bg-surface p-6 text-center card-shadow print:max-w-none print:rounded-none print:border-0 print:shadow-none">
        <p className="text-[11px] uppercase tracking-[0.18em] text-muted print:text-ink">{s.org_name}</p>
        <p className="mt-1 text-[12.5px] text-muted">Личный кабинет в MAX</p>

        {qr ? (
          <img src={qr} alt="QR-код для привязки в MAX" width={260} height={260} className="mx-auto mt-4 size-[260px]" />
        ) : (
          <p className="mt-6 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-[12px] text-warning">
            Ник бота не определён. Проверьте токен на странице «MAX-бот».
          </p>
        )}

        <p className="mt-4 text-[17px] font-semibold">{client.name}</p>
        <p className="text-[13px] text-muted">{fmtPhone(client.phone)}</p>
        {client.plates ? <p className="mt-0.5 font-mono text-[12px] text-muted">{client.plates}</p> : null}

        <p className="mt-4 text-[12.5px] leading-snug text-muted">
          Наведите камеру телефона на QR — откроется бот MAX. В нём: статус ремонта, запись,
          документы и гарантия. Регистрация не нужна.
        </p>
        {s.org_phone ? (
          <p className="mt-3 text-[11.5px] text-muted">Вопросы: {fmtPhone(s.org_phone)}</p>
        ) : null}
      </div>
    </div>
  );
}
