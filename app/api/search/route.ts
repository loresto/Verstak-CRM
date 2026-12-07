import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { globalSearch } from "@/lib/search";

/** Поиск по клиентам, нарядам и каталогу для палитры Ctrl+K. */
export async function GET(request: Request) {
  const me = await currentUser();
  if (!me) return NextResponse.json({ hits: [] }, { status: 401 });

  const q = new URL(request.url).searchParams.get("q") || "";
  const hits = globalSearch(q.slice(0, 80));
  return NextResponse.json({ hits }, { headers: { "Cache-Control": "no-store" } });
}
