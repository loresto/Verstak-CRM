import { documentByToken } from "@/lib/cabinet";
import { renderPdf, type DocKind, type DocPayload } from "@/lib/pdf";

/**
 * PDF документа из клиентского кабинета. Доступ — только по личному токену,
 * и только к документам нарядов этого клиента.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string; id: string }> }
) {
  const { token, id } = await params;
  const doc = documentByToken(token, Number(id));
  if (!doc) return new Response("Документ не найден", { status: 404 });

  try {
    const payload = JSON.parse(doc.payload) as DocPayload;
    const pdf = await renderPdf(doc.kind as DocKind, doc.number, payload, doc.created_at);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(doc.number)}.pdf"`,
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (e) {
    console.error("cabinet PDF error", e);
    return new Response("Не удалось собрать PDF", { status: 500 });
  }
}
