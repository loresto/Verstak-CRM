import { notFound } from "next/navigation";
import { Info, Wallet } from "lucide-react";
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { payButtons, sbpPayment, sbpQrDataUrl } from "@/lib/pay";
import { money } from "@/lib/utils";
import { ClaimButton } from "./claim-button";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Оплата наряда",
  robots: { index: false, follow: false },
};

/**
 * Публичная страница оплаты по ссылке из MAX или от приёмщика.
 * Никаких данных клиента: только номер наряда, машина и сумма.
 */
export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{16,64}$/.test(token)) notFound();

  const order = sqlite
    .prepare(
      `SELECT o.id, o.number, o.status, o.pay_claimed_at,
              v.plate, v.make, v.model,
              COALESCE(d.total, 0) AS total, COALESCE(d.paid, 0) AS paid, COALESCE(d.due, 0) AS due
         FROM orders o
         LEFT JOIN vehicles v ON v.id = o.vehicle_id
         LEFT JOIN order_due d ON d.order_id = o.id
        WHERE o.pay_token = ?`
    )
    .get(token) as
    | {
        id: number;
        number: string;
        status: string;
        pay_claimed_at: string | null;
        plate: string | null;
        make: string | null;
        model: string | null;
        total: number;
        paid: number;
        due: number;
      }
    | undefined;
  if (!order) notFound();

  const org = readSettings(["org_name", "org_phone"]).org_name;
  const pay = sbpPayment();
  const due = Math.max(0, Number(order.due || 0));
  const qr = due > 0 ? await sbpQrDataUrl(260, due) : "";
  const bankUrl = payButtons(due)[0]?.[0];
  const car = [order.make, order.model].filter(Boolean).join(" ");

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[460px] flex-col justify-center px-4 py-10">
      <div className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
        <p className="text-[12px] text-muted">{org}</p>
        <h1 className="mt-0.5 text-[22px] font-semibold leading-tight">Оплата наряда № {order.number}</h1>
        <p className="mt-1 text-[12.5px] text-muted">
          {car || "Автомобиль"}
          {order.plate ? ` · ${order.plate}` : ""}
        </p>

        <div className="mt-4 rounded-xl bg-surface-hover px-4 py-3">
          <p className="text-[11.5px] text-muted">К оплате</p>
          <p className="text-[28px] font-semibold tabular-nums leading-tight">{money(due)}</p>
          {order.paid > 0 ? (
            <p className="mt-0.5 text-[11.5px] text-muted">Уже оплачено: {money(order.paid)}</p>
          ) : null}
        </div>

        {due <= 0 ? (
          <p className="mt-4 flex items-center justify-center gap-1.5 rounded-xl bg-success-soft px-3 py-3 text-center text-[13px] text-success">
            <Wallet className="size-4" /> Наряд оплачен — спасибо!
          </p>
        ) : (
          <>
            <div className="mt-4 space-y-2">
              {bankUrl && bankUrl.type === "link" ? (
                <a
                  href={bankUrl.url}
                  className="flex h-11 items-center justify-center rounded-lg bg-brand px-4 text-[13.5px] font-medium text-white transition hover:bg-brand-hover"
                >
                  Перейти к оплате
                </a>
              ) : null}
              {qr ? (
                <div className="rounded-xl border border-line p-3 text-center">
                  {/* QR приходит data-URL, оптимизатор Next здесь не нужен. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qr} alt="QR для оплаты по СБП" width={200} height={200} className="mx-auto" />
                  <p className="mt-1 text-[11.5px] text-muted">{pay.caption || "Отсканируйте QR в приложении банка"}</p>
                </div>
              ) : null}
              {pay.phone ? (
                <div className="rounded-xl border border-line px-3 py-2.5 text-[12.5px]">
                  <p className="text-muted">Перевод по СБП</p>
                  <p className="font-medium">{pay.bank} · {pay.pretty}</p>
                  {pay.payable ? null : (
                    <p className="mt-1 text-[11px] text-muted">
                      В назначении укажите номер наряда {order.number}.
                    </p>
                  )}
                </div>
              ) : null}
            </div>

            <div className="mt-4">
              {order.pay_claimed_at ? (
                <p className="rounded-xl bg-warning-soft px-3 py-2.5 text-center text-[12.5px] text-warning">
                  Вы сообщили об оплате. Приёмщик проверит поступление и подтвердит.
                </p>
              ) : (
                <ClaimButton token={token} />
              )}
            </div>
          </>
        )}

        <p className="mt-4 flex items-start gap-1.5 text-[11px] text-muted">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          Оплата зачисляется после проверки приёмщиком. Если сумма не совпала — позвоните в сервис.
        </p>
      </div>
      <p className="mt-4 text-center text-[11px] text-muted">{org}</p>
    </main>
  );
}
