import Link from "next/link";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { currentUser } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { resolveBotUsername } from "@/lib/bot/profile";
import { fmtPhone } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PrintClientQr } from "@/components/clients/print-qr";

export const dynamic = "force-dynamic";

/** Наклейка на стойку: новый клиент сканирует и регистрируется сам, без карточки в CRM. */
export default async function NewClientQrPage() {
  const me = await currentUser();
  if (!me) redirect("/login");

  const s = readSettings(["org_name", "org_phone"]);
  const username = await resolveBotUsername();
  const link = username ? `https://max.ru/${username}?start=reg` : "";
  const qr = link
    ? await QRCode.toDataURL(link, { margin: 1, width: 520, errorCorrectionLevel: "M" })
    : "";

  return (
    <div className="min-h-screen bg-surface-sunken p-4 print:bg-surface print:p-0">
      <div className="mx-auto mb-4 flex max-w-[360px] items-center justify-between print:hidden">
        <Button asChild variant="ghost" size="sm">
          <Link href="/clients">← Клиенты</Link>
        </Button>
        <PrintClientQr />
      </div>

      <div className="mx-auto w-full max-w-[360px] rounded-xl2 border border-line bg-surface p-6 text-center card-shadow print:max-w-none print:rounded-none print:border-0 print:shadow-none">
        <p className="text-[11px] uppercase tracking-[0.18em] text-muted print:text-ink">{s.org_name}</p>
        <p className="mt-3 text-[20px] font-semibold leading-tight">Запись и статус ремонта в MAX</p>
        <p className="mt-1 text-[12.5px] text-muted">Для новых клиентов</p>

        {qr ? (
          <img src={qr} alt="QR-код для регистрации в MAX" width={260} height={260} className="mx-auto mt-4 size-[260px]" />
        ) : (
          <p className="mt-6 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-[12px] text-warning">
            Ник бота не определён. Проверьте токен на странице «MAX-бот».
          </p>
        )}

        <p className="mt-4 text-[12.5px] leading-snug text-muted">
          Наведите камеру на QR, откройте бота и нажмите «Поделиться номером» — заведём карточку
          и покажем ваши записи, документы и гарантию. Регистрация занимает полминуты.
        </p>
        {s.org_phone ? <p className="mt-3 text-[11.5px] text-muted">Или позвоните: {fmtPhone(s.org_phone)}</p> : null}
      </div>
    </div>
  );
}
