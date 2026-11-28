import { redirect } from "next/navigation";
import { Wrench } from "lucide-react";
import { loginAction } from "./actions";
import { currentUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";
import { readSettings } from "@/lib/settings";
import { safeInternalPath } from "@/lib/utils";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; login?: string; wait?: string }>;
}) {
  const sp = await searchParams;
  // Сессия проверяется по базе, а не по наличию cookie: устаревшая cookie
  // от прежней базы больше не приводит к петле редиректов.
  const me = await currentUser();
  if (me) redirect(safeInternalPath(sp.next) ?? "/");
  const s = readSettings(["org_name"]);
  // Куда вернуть после входа: только внутренний путь, иначе на главную.
  const next = safeInternalPath(sp.next) ?? "/";
  const waitMin = Math.min(60, Math.max(1, Number(sp.wait) || 15));
  const locked = sp.error === "locked";
  // Ошибка полей: пустые данные или неверная пара — подсвечиваем сами поля,
  // блокировка по перебору — баннером над формой.
  const invalid = sp.error === "1" || sp.error === "empty";
  const fieldError =
    sp.error === "empty"
      ? "Заполните логин и пароль."
      : sp.error === "1"
        ? "Неверный логин или пароль."
        : "";

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden px-4">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-60" />
      <div className="pointer-events-none absolute -top-40 left-1/2 size-[560px] -translate-x-1/2 rounded-full bg-brand/10 blur-3xl" />

      <div className="relative w-full max-w-[400px]">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-brand text-white shadow-lg shadow-brand/25">
            <Wrench className="size-4" />
          </span>
          <div className="leading-tight">
            <p className="text-[15px] font-semibold tracking-tight">Верстак</p>
            <p className="text-[11px] text-muted">{s.org_name}</p>
          </div>
        </div>

        <form
          action={loginAction}
          className="rounded-2xl border border-line bg-surface p-7 card-shadow"
        >
          <h1 className="text-[20px] font-semibold tracking-[-0.02em]">Вход в систему</h1>
          <p className="mt-1 text-[13px] text-muted">Рабочее место администратора и мастера.</p>

          {locked ? (
            <p role="alert" className="form-error mt-4">
              Слишком много неудачных попыток входа. Логин заблокирован на {waitMin} мин.
            </p>
          ) : null}

          <div className="mt-5 space-y-4">
            <div>
              <Label htmlFor="login">Логин</Label>
              <Input
                id="login"
                name="login"
                defaultValue={sp.login || ""}
                autoComplete="username"
                autoFocus
                required
                placeholder="admin"
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? "login-error" : undefined}
              />
            </div>
            <div>
              <Label htmlFor="password">Пароль</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                placeholder="••••••••"
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? "login-error" : undefined}
              />
              {invalid ? <FieldError id="login-error">{fieldError}</FieldError> : null}
            </div>
            <input type="hidden" name="next" value={next} />
            <Button type="submit" size="lg" className="w-full">
              Войти
            </Button>
          </div>
        </form>

        <p className="mt-5 text-center text-[11.5px] text-muted">
          Первый вход: <span className="font-medium text-ink">admin</span> / admin — смените пароль в
          настройках.
        </p>
      </div>
    </div>
  );
}
