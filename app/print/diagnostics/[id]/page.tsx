import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getOrder } from "@/lib/queries";
import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { fmtDate } from "@/lib/date";
import { fmtPhone } from "@/lib/utils";
import { DIAG_GROUPS, DIAG_ITEMS } from "@/lib/diagnostics-data";
import { parseMarks, VERDICTS, type DiagVerdict } from "@/lib/diagnostics";
import { PrintNowButton } from "@/components/documents/print-button";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

function Verdicts({ value, blank }: { value: DiagVerdict; blank: boolean }) {
  if (blank) {
    return (
      <span className="whitespace-nowrap">
        &#9744; OK &nbsp;&#9744; Вним. &nbsp;&#9744; Замена
      </span>
    );
  }
  return (
    <span className="whitespace-nowrap">
      {VERDICTS.map((v, i) => (
        <span key={v.value} className={value === v.value ? "font-bold" : "text-muted"}>
          {i > 0 ? " " : ""}
          {value === v.value ? "\u2611" : "\u2610"} {v.short}
        </span>
      ))}
    </span>
  );
}

export default async function DiagnosticPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ blank?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const { blank: blankQuery } = await searchParams;
  const order = getOrder(Number(id));
  if (!order) notFound();

  const blank = blankQuery === "1";
  const row = sqlite
    .prepare("SELECT marks, comment FROM diagnostics WHERE order_id = ?")
    .get(order.id) as { marks: string; comment: string | null } | undefined;
  const marks = blank ? {} : parseMarks(row?.marks);
  const org = readSettings(["org_name", "org_full_name", "org_phone", "org_address"]);

  return (
    <div className="min-h-screen bg-surface-sunken py-5 print:bg-surface print:py-0">
      <style>{`
        @page { size: A4 landscape; margin: 8mm; }
        @media print {
          .diag-sheet { box-shadow: none !important; width: auto !important; max-width: none !important; min-height: 0 !important; }
          .diag-sheet table { font-size: 7.6pt; }
          .diag-sheet tr { break-inside: avoid; }
        }
      `}</style>

      <div className="no-print mx-auto mb-3 flex w-full max-w-[297mm] flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href={`/orders/${order.id}/diagnostics`}>
              <ArrowLeft className="size-3.5" /> К листу
            </Link>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href={`/print/diagnostics/${order.id}${blank ? "" : "?blank=1"}`}>
              {blank ? "С отметками" : "Пустой бланк"}
            </Link>
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <p className="text-[11.5px] text-muted">
            {blank ? "Пустой бланк для заполнения ручкой" : "Лист с отметками мастера"}
          </p>
          <PrintNowButton />
        </div>
      </div>

      <article
        className="diag-sheet mx-auto bg-surface p-0 text-ink shadow-sm"
        style={{ width: "100%", maxWidth: "281mm", fontFamily: "Arial, 'Segoe UI', sans-serif" }}
      >
        <header className="border-b border-black pb-1.5 text-center">
          <h1 className="text-[15pt] font-bold uppercase leading-tight">
            {org.org_full_name || org.org_name}
          </h1>
          <p className="text-[8.5pt]">
            {[org.org_address, org.org_phone ? `тел. ${fmtPhone(org.org_phone)}` : ""]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <h2 className="mt-1 text-[12pt] font-bold uppercase">Диагностический лист ходовой части</h2>
          <p className="text-[8.5pt]">
            Наряд № {order.number} от {fmtDate(order.created_at)} ·{" "}
            {new Date().toLocaleDateString("ru-RU")} ·{" "}
            {order.client_name || "клиент"} · {fmtPhone(order.client_phone || "")}
          </p>
          <p className="text-[8.5pt]">
            Автомобиль: {[order.make, order.model].filter(Boolean).join(" ") || "—"}
            {order.plate ? ` · ${order.plate}` : ""}
            {order.mileage ? ` · пробег ${order.mileage.toLocaleString("ru-RU")} км` : ""}
          </p>
        </header>

        <p className="mt-1 text-[7.6pt] leading-snug text-ink">
          Отметки: &#9744; OK — норма · &#9744; Вним. — требует внимания · &#9744; Замена — деталь
          подлежит замене · &#9744; признак — выявленный симптом (подтёки, стук, люфт и т. п.). В
          графе «Примечания» указываются замеры и рекомендации.
        </p>

        {DIAG_GROUPS.map((group, gi) => {
          const items = DIAG_ITEMS.filter((i) => i.group === group.key);
          return (
            <section
              key={group.key}
              style={gi > 0 ? { breakBefore: "page", marginTop: "4mm" } : { marginTop: "2mm" }}
            >
              <table className="w-full border-collapse text-[7.8pt]">
                <thead>
                  <tr>
                    <td
                      colSpan={5}
                      className="border border-black bg-surface-sunken px-1 py-0.5 text-center text-[9pt] font-bold uppercase"
                    >
                      {gi + 1}) {group.name}
                    </td>
                  </tr>
                  <tr>
                    <th className="w-[15%] border border-black px-1 py-0.5 text-left">Узел / деталь</th>
                    <th className="w-[35%] border border-black px-1 py-0.5 text-left">
                      Признаки (отметить)
                    </th>
                    <th className="w-[14%] border border-black px-1 py-0.5">ЛЕВАЯ</th>
                    <th className="w-[14%] border border-black px-1 py-0.5">ПРАВАЯ</th>
                    <th className="w-[22%] border border-black px-1 py-0.5">Примечания / замеры</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const m = marks[item.key] || { l: "" as DiagVerdict, r: "" as DiagVerdict };
                    return (
                      <tr key={item.key}>
                        <td className="border border-black px-1 py-[2px] align-top font-medium">
                          {item.name}
                        </td>
                        <td className="border border-black px-1 py-[2px] align-top text-[7pt] leading-snug">
                          {item.signs.map((sign) => {
                            const on = !blank && (m.signs || []).includes(sign);
                            return (
                              <span
                                key={sign}
                                className="mr-1.5 inline-block whitespace-nowrap"
                                style={on ? { fontWeight: 700 } : { color: "#666" }}
                              >
                                {on ? "\u2611" : "\u2610"} {sign}
                              </span>
                            );
                          })}
                          {item.note ? (
                            <span className="text-[6.5pt] text-ink"> ({item.note})</span>
                          ) : null}
                        </td>
                        <td className="border border-black px-1 py-[2px] text-center align-middle text-[7pt]">
                          <Verdicts value={m.l} blank={blank} />
                        </td>
                        <td className="border border-black px-1 py-[2px] text-center align-middle text-[7pt]">
                          <Verdicts value={m.r} blank={blank} />
                        </td>
                        <td className="border border-black px-1 py-[2px] align-top text-[7pt]">
                          {m.note || ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {gi === 0 ? (
                <div className="mt-2 flex justify-between text-[8pt]">
                  <p>Мастер: ______________________________ / ______________________</p>
                  <p>Дата: «____» ______________ 20___ г.</p>
                </div>
              ) : null}
            </section>
          );
        })}

        <div className="mt-2 border border-black px-2 py-1.5">
          <p className="text-[8pt] font-bold">Общий вывод / рекомендации:</p>
          {blank ? (
            <>
              <div className="mt-2 border-b border-muted" />
              <div className="mt-2 border-b border-muted" />
              <div className="mt-2 border-b border-muted" />
            </>
          ) : (
            <p className="mt-1 min-h-[12mm] whitespace-pre-wrap text-[8.5pt]">{row?.comment || "—"}</p>
          )}
        </div>

        <footer className="mt-2 flex flex-wrap items-end justify-between gap-3 text-[8pt]">
          <p>С результатами диагностики ознакомлен: ______________________________ / ______________________</p>
          <p className="text-[7pt] text-ink">
            {blank ? "Заполняется мастером ручкой" : `Лист сформирован в CRM · ${new Date().toLocaleString("ru-RU")}`}
          </p>
        </footer>
      </article>
    </div>
  );
}
