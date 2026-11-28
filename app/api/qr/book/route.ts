import QRCode from "qrcode";
import { NextResponse } from "next/server";
import { readSettings } from "@/lib/settings";

/** QR на страницу онлайн-записи клиента: печатается на наклейке у стойки. */
export async function GET() {
  const s = readSettings(["public_url"]);
  const base = (s.public_url || "").trim().replace(/\/+$/, "");
  if (!base) return new NextResponse("Не задан публичный адрес", { status: 404 });

  const png = await QRCode.toBuffer(`${base}/book`, {
    margin: 1,
    width: 420,
    errorCorrectionLevel: "M",
  });
  return new NextResponse(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
  });
}
