import { maxMe } from "@/lib/max";
import { readSettings, setSettings } from "@/lib/settings";

/**
 * Ник бота для deep link: у бизнес-ботов он вида id<ИНН>_bot и не совпадает
 * с отображаемым именем. Поэтому берём username из MAX API, настройки — запасной вариант.
 */
export async function resolveBotUsername(): Promise<string> {
  const me = await maxMe();
  const fromApi = me.ok ? String((me.data as { username?: string }).username || "").trim() : "";
  if (fromApi) {
    setSettings({ bot_username: fromApi.replace(/^@/, "") });
    return fromApi.replace(/^@/, "");
  }
  return (readSettings(["bot_username"]).bot_username || "").trim().replace(/^@/, "");
}
