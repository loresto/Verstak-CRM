import { fmtDate } from "@/lib/date";
import { fmtPhone } from "@/lib/utils";
import { rublesInWords } from "@/lib/moneywords";
import type { DocPayload } from "@/lib/pdf";

const RUB2 = new Intl.NumberFormat("ru-RU", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function rub(value: number | null | undefined) {
  return RUB2.format(Number(value) || 0);
}

const LINE = "______________________";
const SIGN_CAPTION = "(подпись)                (расшифровка подписи)";

export function DocumentView({
  kind,
  number,
  createdAt,
  payload,
}: {
  kind: string;
  number: string;
  createdAt: string;
  payload: DocPayload;
}) {
  const p = payload;
  const isAct = kind === "act";
  const isInvoice = kind === "invoice";
  const isUpd = kind === "upd";
  const date = createdAt;
  const orgTitle = (p.org.full_name || p.org.name).toUpperCase();
  const address = p.org.legal_address || p.org.address || "";
  const city = p.org.city || "";
  const contactLine = [
    p.org.phone ? `тел.: ${fmtPhone(p.org.phone)}` : "",
    p.org.email || "",
    p.org.site || "",
  ]
    .filter(Boolean)
    .join(", ");
  const requisites = [
    p.org.inn ? `ИНН ${p.org.inn}` : "",
    p.org.kpp ? `КПП ${p.org.kpp}` : "",
    p.org.ogrn ? `ОГРН ${p.org.ogrn}` : "",
    p.org.okpo ? `ОКПО ${p.org.okpo}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const isCompany = p.client.kind === "company";
  const car = [p.vehicle.make, p.vehicle.model].filter(Boolean).join(" ") || "автомобиль";
  const carLine = [
    car,
    p.vehicle.plate ? `гос. рег. знак ${p.vehicle.plate}` : "",
    p.vehicle.vin ? `VIN ${p.vehicle.vin}` : "",
    p.order.mileage ? `пробег ${p.order.mileage.toLocaleString("ru-RU")} км` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const clientText = (() => {
    if (!p.client.name) return "—";
    const parts = [p.client.name];
    if (isCompany) {
      if (p.client.legal_address) parts.push(p.client.legal_address);
      const req = [
        p.client.inn ? `ИНН ${p.client.inn}` : "",
        p.client.kpp ? `КПП ${p.client.kpp}` : "",
        p.client.ogrn ? `ОГРН ${p.client.ogrn}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      if (req) parts.push(req);
      if (p.client.contact) parts.push(`контактное лицо: ${p.client.contact}`);
    }
    if (p.client.phone) parts.push(`тел.: ${fmtPhone(p.client.phone)}`);
    return parts.join(", ");
  })();
  const position = p.org.director_position || "Руководитель";
  const signedBy = p.org.director || p.order.master || "";
  const isWarranty = kind === "warranty";
  const isDefect = kind === "defect";
  const title = isAct
    ? "АКТ ВЫПОЛНЕННЫХ РАБОТ (ОКАЗАННЫХ УСЛУГ)"
    : isInvoice
      ? "СЧЁТ НА ОПЛАТУ"
      : isUpd
        ? "УНИВЕРСАЛЬНЫЙ ПЕРЕДАТОЧНЫЙ ДОКУМЕНТ"
        : isWarranty
          ? "ГАРАНТИЙНЫЙ ТАЛОН"
          : isDefect
            ? "ДЕФЕКТНАЯ ВЕДОМОСТЬ"
            : "ДОГОВОР-ЗАКАЗ";
  const subject = isAct
    ? "о выполнении работ (оказании услуг) по заказ-наряду"
    : isInvoice
      ? "на оплату работ (услуг) и материалов"
      : isUpd
        ? "Статус: 1 — счёт-фактура и передаточный документ (акт)"
        : isWarranty
          ? "к заказ-наряду на выполнение работ (оказание услуг)"
          : isDefect
            ? "к заказ-наряду — перечень неисправностей и согласование работ"
            : "на выполнение работ (оказание услуг)";

  const totalRows = (
    <>
      <tr>
        <td colSpan={4} className="border border-black px-1.5 py-1 text-right font-bold">
          Итого:
        </td>
        <td className="border border-black px-1.5 py-1" />
        <td className="border border-black px-1.5 py-1 text-right font-bold">{rub(p.subtotal)}</td>
      </tr>
      {p.discount > 0 ? (
        <tr>
          <td colSpan={4} className="border border-black px-1.5 py-1 text-right">
            Скидка:
          </td>
          <td className="border border-black px-1.5 py-1" />
          <td className="border border-black px-1.5 py-1 text-right">−{rub(p.discount)}</td>
        </tr>
      ) : null}
      <tr>
        <td colSpan={4} className="border border-black px-1.5 py-1 text-right font-bold">
          Всего к оплате:
        </td>
        <td className="border border-black px-1.5 py-1" />
        <td className="border border-black px-1.5 py-1 text-right font-bold">{rub(p.total)}</td>
      </tr>
    </>
  );

  const worksTable = (
    <table className="mt-2 w-full border-collapse text-[10pt]">
      <thead>
        <tr>
          <th className="w-[26px] border border-black px-1 py-1 text-center text-[9.5pt] font-bold">
            №<br />п/п
          </th>
          <th className="border border-black px-2 py-1 text-left text-[9.5pt] font-bold">
            Наименование работ (услуг), материалов
          </th>
          <th className="w-[38px] border border-black px-1 py-1 text-center text-[9.5pt] font-bold">
            Ед.<br />изм.
          </th>
          <th className="w-[42px] border border-black px-1 py-1 text-center text-[9.5pt] font-bold">
            Кол-<br />во
          </th>
          <th className="w-[78px] border border-black px-1.5 py-1 text-right text-[9.5pt] font-bold">
            Цена,<br />руб.
          </th>
          <th className="w-[84px] border border-black px-1.5 py-1 text-right text-[9.5pt] font-bold">
            Стоимость,<br />руб.
          </th>
        </tr>
      </thead>
      <tbody>
        {p.items.map((i, idx) => (
          <tr key={idx} className="break-inside-avoid">
            <td className="border border-black px-1 py-1 text-center">{idx + 1}</td>
            <td className="border border-black px-2 py-1">{i.name}</td>
            <td className="border border-black px-1 py-1 text-center">
              {i.kind === "part" ? "шт." : "усл."}
            </td>
            <td className="border border-black px-1 py-1 text-center">
              {Number.isInteger(i.qty) ? i.qty : rub(i.qty)}
            </td>
            <td className="border border-black px-1.5 py-1 text-right">{rub(i.price)}</td>
            <td className="border border-black px-1.5 py-1 text-right">{rub(i.qty * i.price)}</td>
          </tr>
        ))}
        {totalRows}
      </tbody>
    </table>
  );

  const totals = (
    <div className="mt-2.5">
      <p className="text-[11pt] font-bold">
        Всего оказано работ (услуг) на сумму {rub(p.total)} руб.
      </p>
      <p className="mt-0.5 text-[11pt]">Сумма прописью: {rublesInWords(p.total)}.</p>
      {p.org.tax_note ? <p className="mt-0.5 text-[10.5pt]">НДС: {p.org.tax_note}.</p> : null}
    </div>
  );

  /** Стороны и основание — общая шапка для акта, талона и ведомости. */
  const partiesTable = (
    <table className="mt-3 w-full border-collapse text-[10.5pt]">
      <tbody>
        <tr>
          <td className="w-[90px] py-0.5 align-top font-bold">Исполнитель:</td>
          <td className="py-0.5 align-top">
            {orgTitle}
            {address ? `, ${address}` : ""}
            {requisites ? `, ${requisites}` : ""}
            {contactLine ? `, ${contactLine}` : ""}
          </td>
        </tr>
        <tr>
          <td className="py-0.5 align-top font-bold">Заказчик:</td>
          <td className="py-0.5 align-top">{clientText}</td>
        </tr>
        <tr>
          <td className="py-0.5 align-top font-bold">Основание:</td>
          <td className="py-0.5 align-top">
            заказ-наряд № {p.order.number} от {fmtDate(p.order.created_at)}
          </td>
        </tr>
        <tr>
          <td className="py-0.5 align-top font-bold">Автомобиль:</td>
          <td className="py-0.5 align-top">{carLine}</td>
        </tr>
      </tbody>
    </table>
  );

  const signatureBlock = (leftTitle: string, leftName: string) => (
    <div className="mt-8 grid grid-cols-2 gap-8 break-inside-avoid text-[10.5pt]">
      <div>
        <p className="font-bold">Исполнитель</p>
        <p className="mt-1.5">{leftTitle}</p>
        <p className="mt-4">
          {LINE} / {leftName || LINE}
        </p>
        <p className="text-[7.5pt] text-ink">{SIGN_CAPTION}</p>
        {isCompany ? <p className="mt-3">М.П.</p> : null}
      </div>
      <div>
        <p className="font-bold">Заказчик</p>
        <p className="mt-1.5">{p.client.name || "\u00a0"}</p>
        <p className="mt-4">
          {LINE} / {p.client.name || LINE}
        </p>
        <p className="text-[7.5pt] text-ink">{SIGN_CAPTION}</p>
        {isCompany ? <p className="mt-3">М.П.</p> : null}
      </div>
    </div>
  );

  // Согласование работ клиентом — печатается в дефектной ведомости.
  const defectApproved = p.items.filter((i) => i.approval === "approved");
  const defectDeclined = p.items.filter((i) => i.approval === "declined");
  const sumRows = (rows: DocPayload["items"]) => rows.reduce((acc, i) => acc + i.qty * i.price, 0);
  const defectUndecided = p.items.length - defectApproved.length - defectDeclined.length;

  return (
    // УПД — форма ТОРГ-12: лист А4 в альбомной ориентации (297×210 мм).
    <article
      className={`print-page doc-paper mx-auto w-full bg-surface text-ink shadow-sm ${
        isUpd
          ? "upd-page max-w-[297mm] text-[11pt] leading-[1.25]"
          : "max-w-[210mm] text-[12pt] leading-[1.3]"
      }`}
      style={
        isUpd
          ? { padding: "10mm 8mm 10mm 12mm", minHeight: "210mm" }
          : { padding: "20mm 10mm 20mm 20mm", minHeight: "297mm" }
      }
    >
      {/* У УПД шапка в стиле ТОРГ-12 — реквизиты стоят в табличной части. */}
      {!isUpd ? (
        <>
          <header className="text-center">
            <p className="text-[14pt] font-bold uppercase leading-tight">{orgTitle}</p>
            {address ? <p className="mt-0.5 text-[10pt]">{address}</p> : null}
            {requisites ? <p className="mt-0.5 text-[10pt]">{requisites}</p> : null}
            {contactLine ? <p className="mt-0.5 text-[10pt]">{contactLine}</p> : null}
          </header>
          <div className="mt-2.5 border-t border-black" />

          <h1 className="mt-4 text-center text-[14pt] font-bold uppercase leading-tight">{title}</h1>
          <p className="mt-0.5 text-center">
            № {number} от {fmtDate(date)}
          </p>
          <div className="mt-2 flex items-start justify-between gap-4">
            <p className="text-[11pt]">{city ? `г. ${city}` : ""}</p>
            <p className="text-right text-[10pt] italic">{subject}</p>
          </div>
        </>
      ) : null}

      {isAct ? (
        <>
          <p className="mt-3 text-justify text-[11pt]">
            Настоящий акт составлен в том, что Исполнитель оказал Заказчику работы (услуги) по
            ремонту и техническому обслуживанию автомобиля {carLine}, а Заказчик принял результат
            работ.
          </p>

          <table className="mt-3 w-full border-collapse text-[10.5pt]">
            <tbody>
              <tr>
                <td className="w-[90px] py-0.5 align-top font-bold">Исполнитель:</td>
                <td className="py-0.5 align-top">
                  {orgTitle}
                  {address ? `, ${address}` : ""}
                  {requisites ? `, ${requisites}` : ""}
                  {contactLine ? `, ${contactLine}` : ""}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 align-top font-bold">Заказчик:</td>
                <td className="py-0.5 align-top">{clientText}</td>
              </tr>
              <tr>
                <td className="py-0.5 align-top font-bold">Основание:</td>
                <td className="py-0.5 align-top">
                  заказ-наряд № {p.order.number} от {fmtDate(p.order.created_at)}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 align-top font-bold">Автомобиль:</td>
                <td className="py-0.5 align-top">{carLine}</td>
              </tr>
            </tbody>
          </table>

          <p className="mt-3 text-[11pt]">Перечень и стоимость выполненных работ (оказанных услуг):</p>
          {worksTable}
          {totals}

          <p className="mt-2.5 text-justify text-[10.5pt]">
            Работы (услуги) выполнены полностью и в срок. Заказчик претензий по объёму, качеству и
            срокам оказания услуг не имеет.
          </p>
          <p className="mt-1 text-justify text-[10.5pt]">
            Стоимость работ определена фиксированным прайсом Исполнителя: фиксированная цена за
            каждую работу.
          </p>
          <p className="mt-1 text-justify text-[10.5pt]">
            Настоящий акт составлен в двух экземплярах, имеющих одинаковую юридическую силу, по
            одному для каждой из сторон.
          </p>

          {signatureBlock(position, signedBy)}
        </>
      ) : null}

      {isInvoice ? (
        <>
          <table className="mt-3 w-full border-collapse text-[10.5pt]">
            <tbody>
              <tr>
                <td className="border border-black px-2 py-1.5">
                  <p>
                    <span className="font-bold">Получатель:</span> {orgTitle}
                    {requisites ? `, ${requisites}` : ""}
                  </p>
                  <p className="mt-0.5">
                    <span className="font-bold">Банк получателя:</span> {p.org.bank || LINE}
                    {p.org.bik ? `, БИК ${p.org.bik}` : ""}
                  </p>
                  <p className="mt-0.5">
                    <span className="font-bold">Расчётный счёт:</span> {p.org.account || LINE}
                    {p.org.corr_account ? `, корреспондентский счёт: ${p.org.corr_account}` : ""}
                  </p>
                  <p className="mt-1">
                    <span className="font-bold">Плательщик:</span> {clientText}
                  </p>
                  <p className="mt-0.5">
                    <span className="font-bold">Назначение платежа:</span> оплата по счёту № {number} от{" "}
                    {fmtDate(date)} за работы (услуги) по заказ-наряду № {p.order.number}.
                  </p>
                </td>
              </tr>
            </tbody>
          </table>

          <p className="mt-3 text-[11pt]">Перечень работ (услуг) и материалов:</p>
          {worksTable}
          {totals}

          <p className="mt-2.5 text-justify text-[10.5pt]">
            Счёт действителен к оплате в течение трёх банковских дней. Оплата счёта означает
            согласие с объёмом и стоимостью работ.
          </p>
          <p className="mt-1 text-justify text-[10.5pt]">
            Стоимость работ определена фиксированным прайсом Исполнителя: фиксированная цена за
            каждую работу.
          </p>

          <div className="mt-8 grid grid-cols-2 gap-8 break-inside-avoid text-[10.5pt]">
            <div>
              <p>{position}</p>
              <p className="mt-4">
                {LINE} / {signedBy || LINE}
              </p>
              <p className="text-[7.5pt] text-ink">{SIGN_CAPTION}</p>
              <p className="mt-3">М.П.</p>
            </div>
            <div>
              <p>Главный бухгалтер</p>
              <p className="mt-4">
                {LINE} / {LINE}
              </p>
              <p className="text-[7.5pt] text-ink">{SIGN_CAPTION}</p>
            </div>
          </div>
        </>
      ) : null}

      {isUpd ? (
        <>
          <table className="mt-2 w-full border-collapse text-[8.5pt]">
            <tbody>
              <tr>
                <td className="w-[150px] py-0.5 pr-2 align-top">Организация-отправитель (продавец)</td>
                <td className="py-0.5 align-top">
                  {orgTitle}
                  {address ? `, ${address}` : ""}
                  {contactLine ? `, ${contactLine}` : ""}
                </td>
                <td className="w-[52px] whitespace-nowrap py-0.5 pl-2 text-right align-top text-[7.5pt]">
                  по ОКПО
                </td>
                <td className="w-[62px] py-0.5 text-center align-top">{p.org.okpo || "—"}</td>
              </tr>
              <tr>
                <td className="py-0.5 pr-2 align-top">Грузополучатель (покупатель)</td>
                <td className="py-0.5 align-top">{clientText}</td>
                <td className="w-[52px] whitespace-nowrap py-0.5 pl-2 text-right align-top text-[7.5pt]">
                  по ОКПО
                </td>
                <td className="py-0.5 text-center align-top">—</td>
              </tr>
              <tr>
                <td className="py-0.5 pr-2 align-top">Поставщик</td>
                <td className="py-0.5 align-top">
                  {orgTitle}
                  {address ? `, ${address}` : ""}
                </td>
                <td className="w-[52px] whitespace-nowrap py-0.5 pl-2 text-right align-top text-[7.5pt]">
                  по ОКПО
                </td>
                <td className="py-0.5 text-center align-top">{p.org.okpo || "—"}</td>
              </tr>
              <tr>
                <td className="py-0.5 pr-2 align-top">Плательщик</td>
                <td className="py-0.5 align-top">{p.client.name || "—"}</td>
                <td className="w-[52px] whitespace-nowrap py-0.5 pl-2 text-right align-top text-[7.5pt]">
                  по ОКПО
                </td>
                <td className="py-0.5 text-center align-top">—</td>
              </tr>
              <tr>
                <td className="py-0.5 pr-2 align-top">Основание</td>
                <td colSpan={3} className="py-0.5 align-top">
                  заказ-наряд № {p.order.number} от {fmtDate(p.order.created_at)}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 pr-2 align-top">Транспортное средство</td>
                <td colSpan={3} className="py-0.5 align-top">
                  {carLine}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 pr-2 align-top">Вид операции</td>
                <td colSpan={3} className="py-0.5 align-top">
                  реализация работ (услуг)
                </td>
              </tr>
            </tbody>
          </table>

          <div className="mt-4 flex items-end justify-between gap-4">
            <h2 className="text-[12pt] font-bold uppercase leading-tight">{title}</h2>
            <table className="border-collapse text-center text-[8pt]">
              <thead>
                <tr>
                  <th className="border border-black px-2 py-0.5 font-normal">Номер документа</th>
                  <th className="border border-black px-2 py-0.5 font-normal">Дата составления</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black px-2 py-1 font-bold">{number}</td>
                  <td className="border border-black px-2 py-1">{fmtDate(date)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-1.5 text-[8pt] italic">
            Статус документа: 1 — счёт-фактура и передаточный документ (акт)
          </p>

          <table className="mt-2 w-full table-fixed border-collapse text-[6.5pt]">
            <colgroup>
              {/* Пропорции колонок ТОРГ-12 для альбомного листа. */}
              <col style={{ width: "3%" }} />
              <col style={{ width: "24%" }} />
              <col style={{ width: "4%" }} />
              <col style={{ width: "7%" }} />
              <col style={{ width: "5%" }} />
              <col style={{ width: "4%" }} />
              <col style={{ width: "5%" }} />
              <col style={{ width: "5%" }} />
              <col style={{ width: "5%" }} />
              <col style={{ width: "5%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "4%" }} />
              <col style={{ width: "5%" }} />
              <col style={{ width: "8%" }} />
            </colgroup>
            <thead>
              <tr className="text-center align-middle leading-tight">
                <th rowSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  №<br />п/п
                </th>
                <th colSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  Товар
                </th>
                <th colSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  Единица измерения
                </th>
                <th rowSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  Вид упаковки
                </th>
                <th colSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  Количество
                </th>
                <th rowSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  Масса брутто
                </th>
                <th rowSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  Масса нетто
                </th>
                <th rowSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  Цена, руб. коп.
                </th>
                <th rowSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  Сумма без НДС, руб. коп.
                </th>
                <th colSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  НДС
                </th>
                <th rowSpan={2} className="border border-black px-0.5 py-1 font-bold">
                  Сумма с НДС, руб. коп.
                </th>
              </tr>
              <tr className="text-center align-middle leading-tight">
                <th className="border border-black px-0.5 py-1 font-bold">
                  наименование, характеристика, сорт, артикул товара
                </th>
                <th className="border border-black px-0.5 py-1 font-bold">код</th>
                <th className="border border-black px-0.5 py-1 font-bold">наименование</th>
                <th className="border border-black px-0.5 py-1 font-bold">код по ОКЕИ</th>
                <th className="border border-black px-0.5 py-1 font-bold">в одном месте</th>
                <th className="border border-black px-0.5 py-1 font-bold">мест, штук</th>
                <th className="border border-black px-0.5 py-1 font-bold">ставка, %</th>
                <th className="border border-black px-0.5 py-1 font-bold">сумма, руб. коп.</th>
              </tr>
            </thead>
            <tbody>
              {p.items.map((i, idx) => {
                const sum = i.qty * i.price;
                const isPart = i.kind === "part";
                return (
                  <tr key={idx} className="break-inside-avoid align-middle">
                    <td className="border border-black px-0.5 py-1 text-center">{idx + 1}</td>
                    <td className="border border-black px-1 py-1 leading-tight">{i.name}</td>
                    <td className="border border-black px-0.5 py-1 text-center">—</td>
                    <td className="border border-black px-0.5 py-1 text-center">
                      {isPart ? "шт." : "усл."}
                    </td>
                    <td className="border border-black px-0.5 py-1 text-center">
                      {isPart ? "796" : "876"}
                    </td>
                    <td className="border border-black px-0.5 py-1 text-center">—</td>
                    <td className="border border-black px-0.5 py-1 text-center">
                      {Number.isInteger(i.qty) ? i.qty : rub(i.qty)}
                    </td>
                    <td className="border border-black px-0.5 py-1 text-center">
                      {Number.isInteger(i.qty) ? i.qty : rub(i.qty)}
                    </td>
                    <td className="border border-black px-0.5 py-1 text-center">—</td>
                    <td className="border border-black px-0.5 py-1 text-center">—</td>
                    <td className="border border-black px-1 py-1 text-right">{rub(i.price)}</td>
                    <td className="border border-black px-1 py-1 text-right">{rub(sum)}</td>
                    <td className="border border-black px-0.5 py-1 text-center">б/Н</td>
                    <td className="border border-black px-0.5 py-1 text-center">—</td>
                    <td className="border border-black px-1 py-1 text-right">{rub(sum)}</td>
                  </tr>
                );
              })}
              <tr>
                <td colSpan={11} className="border border-black px-1 py-1 text-right">
                  Итого
                </td>
                <td className="border border-black px-1 py-1 text-right">{rub(p.subtotal)}</td>
                <td className="border border-black px-0.5 py-1 text-center">Х</td>
                <td className="border border-black px-0.5 py-1 text-center">Х</td>
                <td className="border border-black px-1 py-1 text-right">{rub(p.subtotal)}</td>
              </tr>
              {p.discount > 0 ? (
                <tr>
                  <td colSpan={11} className="border border-black px-1 py-1 text-right">
                    Скидка
                  </td>
                  <td className="border border-black px-1 py-1 text-right">−{rub(p.discount)}</td>
                  <td className="border border-black px-0.5 py-1 text-center">Х</td>
                  <td className="border border-black px-0.5 py-1 text-center">Х</td>
                  <td className="border border-black px-1 py-1 text-right">−{rub(p.discount)}</td>
                </tr>
              ) : null}
              <tr className="font-bold">
                <td colSpan={11} className="border border-black px-1 py-1 text-right">
                  Всего по накладной
                </td>
                <td className="border border-black px-1 py-1 text-right">{rub(p.total)}</td>
                <td className="border border-black px-0.5 py-1 text-center">Х</td>
                <td className="border border-black px-0.5 py-1 text-center">Х</td>
                <td className="border border-black px-1 py-1 text-right">{rub(p.total)}</td>
              </tr>
            </tbody>
          </table>

          <p className="mt-2 text-[8.5pt]">
            Всего наименований {p.items.length}, на сумму {rub(p.total)} руб.
          </p>
          <p className="mt-0.5 text-[8.5pt]">Сумма прописью: {rublesInWords(p.total)}.</p>
          <p className="mt-0.5 text-[8pt]">
            {p.org.tax_note
              ? `НДС: ${p.org.tax_note}.`
              : "НДС не предъявляется (графа «НДС» — «б/Н»): организация применяет освобождение от НДС."}
          </p>
          <p className="mt-1 text-justify text-[8.5pt]">
            Основание: заказ-наряд № {p.order.number} от {fmtDate(p.order.created_at)}. Работы (услуги)
            переданы, услуги оказаны в полном объёме, стороны претензий друг к другу не имеют.
          </p>

          <div className="mt-5 grid grid-cols-2 gap-8 break-inside-avoid text-[8.5pt]">
            <div>
              <p className="font-bold">Отпуск работ (услуг) разрешил</p>
              <p className="mt-0.5 text-[8pt]">{position}</p>
              <p className="mt-4">
                {LINE} / {signedBy || LINE}
              </p>
              <p className="text-[6pt] text-ink">
                (должность)                (подпись)                (расшифровка подписи)
              </p>

              <p className="mt-4 font-bold">Главный (старший) бухгалтер</p>
              <p className="mt-4">
                {LINE} / {LINE}
              </p>
              <p className="text-[6pt] text-ink">
                (должность)                (подпись)                (расшифровка подписи)
              </p>

              <p className="mt-4 font-bold">Отпуск работ (услуг) произвёл</p>
              <p className="mt-0.5 text-[8pt]">{p.order.master ? `мастер ${p.order.master}` : "мастер"}</p>
              <p className="mt-4">
                {LINE} / {p.order.master || LINE}
              </p>
              <p className="text-[6pt] text-ink">
                (должность)                (подпись)                (расшифровка подписи)
              </p>

              <p className="mt-4">М.П. «____» ____________ 20__ г.</p>
            </div>
            <div>
              <p className="font-bold">Работы (услуги) принял</p>
              <p className="mt-0.5 text-[8pt]">{p.client.name || "\u00a0"}</p>
              <p className="mt-4">
                {LINE} / {p.client.name || LINE}
              </p>
              <p className="text-[6pt] text-ink">
                (должность)                (подпись)                (расшифровка подписи)
              </p>

              <p className="mt-4">По доверенности № ______________ от «____» ______________ 20__ г.</p>
              <p className="mt-4">М.П. «____» ____________ 20__ г.</p>
            </div>
          </div>
        </>
      ) : null}

      {kind === "contract" ? (
        <>
          <table className="mt-3 w-full border-collapse text-[9.5pt]">
            <tbody>
              <tr>
                <td className="w-1/2 border border-black px-2 py-1.5 align-top">
                  <p className="font-bold">ИСПОЛНИТЕЛЬ</p>
                  <p className="mt-1 font-bold">{orgTitle}</p>
                  {address ? <p>{address}</p> : null}
                  {requisites ? <p>{requisites}</p> : null}
                  {p.org.bank ? (
                    <p>
                      Банк: {p.org.bank}
                      {p.org.bik ? `, БИК ${p.org.bik}` : ""}
                    </p>
                  ) : null}
                  {p.org.account ? (
                    <p>
                      Р/с: {p.org.account}
                      {p.org.corr_account ? `, к/с: ${p.org.corr_account}` : ""}
                    </p>
                  ) : null}
                  {contactLine ? <p>{contactLine}</p> : null}
                </td>
                <td className="border border-black px-2 py-1.5 align-top">
                  <p className="font-bold">ЗАКАЗЧИК</p>
                  <p className="mt-1 font-bold">{p.client.name || "—"}</p>
                  {isCompany && p.client.legal_address ? <p>{p.client.legal_address}</p> : null}
                  {isCompany ? (
                    <p>
                      {[
                        p.client.inn ? `ИНН ${p.client.inn}` : "",
                        p.client.kpp ? `КПП ${p.client.kpp}` : "",
                        p.client.ogrn ? `ОГРН ${p.client.ogrn}` : "",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  ) : null}
                  {p.client.phone ? <p>тел.: {fmtPhone(p.client.phone)}</p> : null}
                  {isCompany && p.client.contact ? (
                    <p>контактное лицо: {p.client.contact}</p>
                  ) : null}
                </td>
              </tr>
            </tbody>
          </table>

          <p className="mt-2.5 text-justify text-[11pt]">
            Исполнитель и Заказчик, именуемые в дальнейшем «Стороны», заключили настоящий
            договор-заказ о нижеследующем.
          </p>

          <p className="mt-2 font-bold text-[11pt]">1. Предмет договора</p>
          <p className="mt-0.5 text-justify text-[11pt]">
            1.1. Исполнитель обязуется выполнить работы (оказать услуги) по ремонту и техническому
            обслуживанию автомобиля {carLine}, а Заказчик — принять и оплатить результат работ.
          </p>
          <p className="mt-0.5 text-justify text-[11pt]">
            1.2. Перечень работ (услуг) и материалов приведён в таблице. Цены являются
            фиксированными: за каждую работу установлена единая цена по прайсу Исполнителя.
          </p>

          <p className="mt-2 font-bold text-[11pt]">2. Стоимость работ и порядок расчётов</p>
          <p className="mt-0.5 text-justify text-[11pt]">
            2.1. Общая стоимость работ (услуг) и материалов составляет {rub(p.total)} руб.
            {p.discount > 0 ? ` (с учётом скидки ${rub(p.discount)} руб.)` : ""}.
          </p>
          <p className="mt-0.5 text-justify text-[11pt]">
            2.2. Заказчик оплачивает работы в день выдачи автомобиля наличными, банковской картой
            или безналичным переводом.
          </p>

          <p className="mt-2 font-bold text-[11pt]">3. Сроки и приёмка</p>
          <p className="mt-0.5 text-justify text-[11pt]">
            3.1. Начало работ — {fmtDate(p.order.created_at)}. Окончание работ —{" "}
            {p.order.closed_at ? fmtDate(p.order.closed_at) : "по завершении работ"}.
          </p>
          <p className="mt-0.5 text-justify text-[11pt]">
            3.2. Приёмка результата работ оформляется актом выполненных работ, который
            подписывается Сторонами.
          </p>

          <p className="mt-2 font-bold text-[11pt]">4. Перечень работ (услуг) и материалов</p>
          {worksTable}
          {totals}

          <p className="mt-2 font-bold text-[11pt]">5. Заключительные положения</p>
          <p className="mt-0.5 text-justify text-[11pt]">
            5.1. Договор вступает в силу с момента подписания Сторонами и действует до полного
            исполнения обязательств. Договор составлен в двух экземплярах, имеющих одинаковую
            юридическую силу.
          </p>

          {signatureBlock(position, signedBy)}
        </>
      ) : null}

      {isWarranty ? (
        <>
          <p className="mt-3 text-justify text-[11pt]">
            Гарантийный талон выдан Исполнителем Заказчику на автомобиль {carLine} по заказ-наряду №{" "}
            {p.order.number} от {fmtDate(p.order.created_at)}.
            {p.order.mileage ? ` Пробег при выдаче: ${p.order.mileage} км.` : ""}
          </p>

          {partiesTable}

          <p className="mt-3 text-[11pt]">
            Перечень работ и материалов, на которые распространяется гарантия:
          </p>
          {worksTable}
          {totals}

          <p className="mt-2.5 text-justify text-[10.5pt]">
            Гарантийный срок: 12 месяцев или 20 000 км пробега — в зависимости от того, что наступит
            раньше, если иной срок не указан в заказ-наряде.
          </p>
          <p className="mt-1 text-justify text-[10.5pt]">
            Гарантия распространяется на выполненные работы и на детали, установленные Исполнителем.
          </p>
          <p className="mt-1 text-justify text-[10.5pt]">
            Гарантия не действует, если: автомобиль эксплуатировался с нарушением правил или
            перегревался; повреждения возникли в результате ДТП, удара, попадания воды или иных
            внешних воздействий; вмешательство в узлы выполняли третьи лица; не проводилось
            рекомендованное обслуживание; неисправность вызвана естественным износом деталей, не
            заменённых при ремонте.
          </p>
          <p className="mt-1 text-justify text-[10.5pt]">
            Заказчик ознакомлен с условиями гарантии, получил рекомендации по эксплуатации и
            обязуется обращаться по гарантийным случаям до истечения срока гарантии.
          </p>
          <p className="mt-1 text-justify text-[10.5pt]">
            Талон действителен при предъявлении вместе с заказ-нарядом и документом, подтверждающим
            оплату.
          </p>

          {signatureBlock(position, signedBy)}
        </>
      ) : null}

      {isDefect ? (
        <>
          <p className="mt-3 text-justify text-[11pt]">
            При осмотре автомобиля {carLine} по заказ-наряду № {p.order.number} от{" "}
            {fmtDate(p.order.created_at)} выявлены перечисленные ниже неисправности и определены
            работы, необходимые для их устранения.
            {p.order.complaint ? ` Причина обращения: ${p.order.complaint}.` : ""}
          </p>

          {partiesTable}

          <p className="mt-3 text-[11pt]">Перечень выявленных неисправностей и работ:</p>
          <table className="mt-2 w-full border-collapse text-[10pt]">
            <thead>
              <tr>
                <th className="w-[26px] border border-black px-1 py-1 text-center text-[9.5pt] font-bold">
                  №<br />п/п
                </th>
                <th className="border border-black px-2 py-1 text-left text-[9.5pt] font-bold">
                  Выявленная неисправность, работа (услуга)
                </th>
                <th className="w-[40px] border border-black px-1 py-1 text-center text-[9.5pt] font-bold">
                  Кол-<br />во
                </th>
                <th className="w-[76px] border border-black px-1.5 py-1 text-right text-[9.5pt] font-bold">
                  Цена,<br />руб.
                </th>
                <th className="w-[84px] border border-black px-1.5 py-1 text-right text-[9.5pt] font-bold">
                  Стоимость,<br />руб.
                </th>
                <th className="w-[68px] border border-black px-1 py-1 text-center text-[9.5pt] font-bold">
                  Согла-<br />совано
                </th>
                <th className="w-[52px] border border-black px-1 py-1 text-center text-[9.5pt] font-bold">
                  Отказ
                </th>
              </tr>
            </thead>
            <tbody>
              {p.items.map((i, idx) => (
                <tr key={idx} className="break-inside-avoid">
                  <td className="border border-black px-1 py-1 text-center">{idx + 1}</td>
                  <td className="border border-black px-2 py-1">{i.name}</td>
                  <td className="border border-black px-1 py-1 text-center">
                    {Number.isInteger(i.qty) ? i.qty : rub(i.qty)}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">{rub(i.price)}</td>
                  <td className="border border-black px-1.5 py-1 text-right">{rub(i.qty * i.price)}</td>
                  <td className="border border-black px-1 py-1 text-center font-bold">
                    {i.approval === "approved" ? "V" : ""}
                  </td>
                  <td className="border border-black px-1 py-1 text-center font-bold">
                    {i.approval === "declined" ? "V" : ""}
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={4} className="border border-black px-1.5 py-1 text-right font-bold">
                  Итого:
                </td>
                <td className="border border-black px-1.5 py-1 text-right font-bold">
                  {rub(sumRows(p.items))}
                </td>
                <td className="border border-black px-1 py-1" />
                <td className="border border-black px-1 py-1" />
              </tr>
            </tbody>
          </table>

          <p className="mt-2.5 text-justify text-[10.5pt]">
            Согласовано работ на сумму {rub(sumRows(defectApproved))} руб., от работ на сумму{" "}
            {rub(sumRows(defectDeclined))} руб. заказчик отказался.
            {defectUndecided > 0 ? ` Без решения заказчика осталось позиций: ${defectUndecided}.` : ""}
          </p>
          <p className="mt-1 text-justify text-[10.5pt]">
            Отметка «V» в графе «Согласовано» означает согласие заказчика на выполнение работы по
            указанной стоимости и на использование материалов, необходимых для её выполнения. Отметка
            «V» в графе «Отказ» означает отказ от работы: такая работа исполнителем не выполняется,
            оплате не подлежит, ответственность за возможные последствия отказа исполнитель не несёт.
          </p>
          <p className="mt-1 text-justify text-[10.5pt]">
            Заказчик подтверждает, что перечень неисправностей, объём и стоимость работ ему разъяснены
            и понятны. Ведомость составлена в двух экземплярах, по одному для каждой из сторон, и
            является приложением к заказ-наряду.
          </p>

          {signatureBlock(position, signedBy)}
        </>
      ) : null}
    </article>
  );
}
