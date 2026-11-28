import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { renderPdf, type DocKind, type DocPayload } from "@/lib/pdf";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser();
  if (!user) return new Response("Не авторизован", { status: 401 });

  const { id } = await params;
  const doc = sqlite
    .prepare("SELECT id, kind, number, payload, created_at FROM documents WHERE id = ?")
    .get(Number(id)) as
    | {
        id: number;
        kind: DocKind;
        number: string;
        payload: string;
        created_at: string;
      }
    | undefined;
  if (!doc) return new Response("Документ не найден", { status: 404 });

  try {
    const payload = JSON.parse(doc.payload) as DocPayload;
    const pdf = await renderPdf(doc.kind, doc.number, payload, doc.created_at);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(doc.number)}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("PDF error", e);
    return new Response("Не удалось собрать PDF", { status: 500 });
  }
}
