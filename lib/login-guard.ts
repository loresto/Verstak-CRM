import { db, loginAttempts, sqlite } from "@/lib/db";

/**
 * Защита входа от перебора пароля.
 *
 * Приложение живёт в локальной сети и доступно с телефонов, поэтому после серии
 * неудачных попыток логин блокируется на окно WINDOW_MIN минут. Попытки хранятся
 * в SQLite (`login_attempts`), поэтому блокировка не сбрасывается перезапуском сервера.
 */
export const WINDOW_MIN = 15;
/** Сколько неудач на один логин за окно. */
const MAX_PER_LOGIN = 8;
/** Столько же на один IP — работает, когда приложение стоит за прокси с X-Forwarded-For. */
const MAX_PER_IP = 20;
/** Сколько дней хранить историю попыток. */
const KEEP_DAYS = 2;

const GATE_SQL = `
  SELECT
    SUM(CASE WHEN login = @login THEN 1 ELSE 0 END) AS login_fails,
    SUM(CASE WHEN @ip <> '' AND ip = @ip THEN 1 ELSE 0 END) AS ip_fails,
    CAST((julianday('now','localtime') - julianday(MIN(created_at))) * 1440 AS INTEGER) AS oldest_min
  FROM login_attempts
  WHERE created_at > datetime('now','localtime', @window)
`;

export type LoginGate = { blocked: boolean; loginFails: number; waitMin: number };

/** Логин в том виде, в каком он хранится и сравнивается. */
export function normalizeLogin(login: string) {
  return login.trim().toLowerCase().slice(0, 64);
}

/** Можно ли пробовать вход и сколько минут ждать, если лимит уже исчерпан. */
export function loginGate(login: string, ip: string): LoginGate {
  const row = sqlite.prepare(GATE_SQL).get({
    login: normalizeLogin(login),
    ip: ip.slice(0, 64),
    window: `-${WINDOW_MIN} minutes`,
  }) as
    | { login_fails: number | null; ip_fails: number | null; oldest_min: number | null }
    | undefined;

  const loginFails = row?.login_fails ?? 0;
  const ipFails = row?.ip_fails ?? 0;
  const blocked = loginFails >= MAX_PER_LOGIN || ipFails >= MAX_PER_IP;
  const oldest = row?.oldest_min ?? 0;
  return {
    blocked,
    loginFails,
    waitMin: blocked ? Math.min(WINDOW_MIN, Math.max(1, WINDOW_MIN - oldest)) : 0,
  };
}

/** Записать неудачную попытку и подчистить старую историю. */
export function noteLoginFailure(login: string, ip: string) {
  db.insert(loginAttempts)
    .values({ login: normalizeLogin(login), ip: ip.slice(0, 64) })
    .run();
  sqlite
    .prepare("DELETE FROM login_attempts WHERE created_at < datetime('now','localtime', ?)")
    .run(`-${KEEP_DAYS} days`);
}

/** Успешный вход: снять блокировку с логина и адреса. */
export function clearLoginFailures(login: string, ip: string) {
  sqlite
    .prepare("DELETE FROM login_attempts WHERE login = @login OR (@ip <> '' AND ip = @ip)")
    .run({ login: normalizeLogin(login), ip: ip.slice(0, 64) });
}
