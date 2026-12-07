import { redirect } from "next/navigation";
import Link from "next/link";
import { CalendarPlus, Wrench } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { navCounts } from "@/lib/queries";
import { maybeDailyBackup } from "@/lib/backup";
import { MobileNav, Sidebar } from "@/components/nav";
import { QuickKeys } from "@/components/quick-keys";
import { GlobalSearch } from "@/components/global-search";
import { SystemStatus } from "@/components/system-status";
import { maybeAlertHealth } from "@/lib/health";
import { Button } from "@/components/ui/button";

const MONTHS = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];
const DAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  // Ежедневная копия не должна зависеть от запущенного бота: делаем при первом входе за день.
  void maybeDailyBackup().catch(() => undefined);
  // Если бот или печать отвалились — предупредим админа в MAX (не чаще раза в 6 часов).
  void maybeAlertHealth().catch(() => undefined);
  const s = readSettings(["org_name"]);
  const now = new Date();
  const today = `${DAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}`;

  return (
    <div className="min-h-screen">
      <Sidebar user={user} org={s.org_name} />

      <div className="lg:pl-[236px]">
        <header className="app-header sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-2.5 lg:hidden">
            <span className="grid size-8 place-items-center rounded-lg bg-brand text-white">
              <Wrench className="size-4" />
            </span>
            <span className="text-sm font-semibold">Верстак</span>
          </div>
          <p className="hidden text-[13px] text-muted first-letter:uppercase lg:block">{today}</p>
          <div className="flex items-center gap-2">
            {user.role !== "master" ? <SystemStatus /> : null}
            <GlobalSearch />
            <Button asChild size="sm" variant="secondary" className="hidden sm:inline-flex">
              <Link href="/orders">Все наряды</Link>
            </Button>
            <Button asChild size="sm" title="Новая запись — клавиша N">
              <Link href="/bookings?new=1">
                <CalendarPlus className="size-4" />
                Новая запись
              </Link>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 pb-24 sm:px-6 2xl:max-w-[1900px] lg:pb-10">
          {children}
        </main>
      </div>

      <MobileNav user={user} counts={navCounts()} />
      <QuickKeys />
    </div>
  );
}
