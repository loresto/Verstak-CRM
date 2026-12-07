import { NextResponse, type NextRequest } from "next/server";

// /book — публичная онлайн-запись, /my — клиентский кабинет по личному токену,
// /pay — оплата наряда по ссылке (токен в адресе, без входа в CRM).
const PUBLIC = ["/login", "/api/bot/webhook", "/api/health", "/book", "/my", "/pay"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const hasSession = req.cookies.has("crm3_session");

  if (!isPublic && !hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  // Со /login больше не редиректим по одной только cookie: она может остаться
  // от прежней базы, и тогда middleware с layout уходили в бесконечный цикл.
  // Настоящую сессию проверяет сама страница входа (currentUser → redirect).

  const res = NextResponse.next();
  res.headers.set("X-Frame-Options", "SAMEORIGIN");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "same-origin");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest).*)"],
};
