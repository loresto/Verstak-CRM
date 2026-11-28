import QRCode from "qrcode";
import { readSettings } from "@/lib/settings";
import { digits, fmtPhone } from "@/lib/utils";
import type { MaxButton } from "@/lib/max";

/**
 * Оплата по СБП (Ozon Банк).
 *
 * В MAX клиенту уходит кнопка-ссылка на платёжную ссылку банка: если в ссылке
 * есть `{сумма}`, CRM подставляет сумму по наряду. QR-код в документах строится
 * из той же ссылки (с суммой документа); если ссылки нет — из номера телефона.
 * Подпись рядом с QR содержит банк и номер для перевода по СБП.
 */

export type SbpPayment = {
  /** Номер получателя, 10 цифр. */
  phone: string;
  /** Отформатированный номер: +7 922 139-69-09. */
  pretty: string;
  bank: string;
  /** Платёжная ссылка из приложения/кабинета банка (может быть пустой). */
  link: string;
  /** Подпись для документа и сообщения. */
  caption: string;
  /** Печатать QR в документах (по умолчанию выключено). */
  inDocs: boolean;
  /** true — есть платёжная ссылка, кнопка в MAX поведёт на оплату. */
  payable: boolean;
};

export function sbpPayment(): SbpPayment {
  const s = readSettings(["pay_sbp_phone", "pay_sbp_bank", "pay_sbp_link", "pay_qr_docs"]);
  const phone = digits(s.pay_sbp_phone || "").slice(-10);
  const pretty = fmtPhone(phone);
  const bank = String(s.pay_sbp_bank || "").trim() || "Ozon Банк";
  const link = String(s.pay_sbp_link || "").trim();
  return {
    phone,
    pretty,
    bank,
    link,
    caption: phone ? `Оплата по СБП · ${bank} · ${pretty}` : "",
    inDocs: s.pay_qr_docs === "1",
    payable: Boolean(link),
  };
}

/** Сумма в ссылке банка: место `{сумма}` (можно `{sum}` или `{amount}`). */
const AMOUNT_PLACEHOLDER = /\{(сумма|sum|amount)\}/i;

/** Ссылка с подставленной суммой; без суммы метка остаётся пустой. */
function withAmount(link: string, amount?: number | null): string {
  const value = amount && amount > 0 ? String(Math.round(amount)) : "";
  return link.replace(/\{(сумма|sum|amount)\}/gi, value);
}

/**
 * Кнопка оплаты для MAX: пустой массив, если ссылки нет.
 * Сумму пишем в подписи кнопки только если банк принимает её параметром
 * (`{сумма}` в ссылке). Иначе сумму вводит плательщик — она есть в тексте сообщения.
 */
export function payButtons(amount?: number | null): MaxButton[][] {
  const pay = sbpPayment();
  if (!pay.link) return [];
  const text =
    AMOUNT_PLACEHOLDER.test(pay.link) && amount && amount > 0
      ? `💳 Оплатить ${Math.round(amount).toLocaleString("ru-RU")} ₽`
      : "💳 Оплатить";
  return [[{ type: "link", text, url: withAmount(pay.link, amount) }]];
}

/**
 * QR как data URL для PDF: платёжная ссылка с суммой, а если ссылки нет —
 * номер телефона для перевода по СБП. pdfmake принимает base64-картинку.
 */
export async function sbpQrDataUrl(width = 240, amount?: number | null): Promise<string> {
  const pay = sbpPayment();
  const payload = pay.link ? withAmount(pay.link, amount) : pay.phone ? `+7${pay.phone}` : "";
  if (!payload) return "";
  return QRCode.toDataURL(payload, { margin: 1, width, errorCorrectionLevel: "M" });
}
