import { currentUser } from "@/lib/auth";
import { navCounts } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Не авторизован", { status: 401 });
  return Response.json(navCounts(), {
    headers: { "Cache-Control": "no-store" },
  });
}
