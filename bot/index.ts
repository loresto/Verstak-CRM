/**
 * MAX-бот: отдельный процесс, общая БД с CRM.
 * Запуск: npm run bot
 */
import { sqlite } from "../lib/db";
import { readSettings, setSettings } from "../lib/settings";
import { handleUpdate } from "../lib/bot/core";
import { runReminders } from "../lib/reminders";
import { runDigest } from "../lib/bot/digest";
import { maybeDailyBackup } from "../lib/backup";
import { flushNotifications } from "../lib/notify";
import { maxMe, maxUpdates, type MaxUpdate } from "../lib/max";

let running = true;
let marker: string | number | undefined;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// Локальное время — как в остальной CRM; toISOString дал бы UTC и «пульс» выглядел бы старым.
function localNow() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/**
 * Обработка одного события с ограничением по времени: зависший ответ ИИ или
 * MAX не должен блокировать весь бот и следующие сообщения.
 */
async function handleEvent(update: MaxUpdate, timeoutMs = 60_000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      handleUpdate(update),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("таймаут обработки события")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function main() {
  const s = readSettings(["bot_token", "bot_enabled", "bot_marker", "bot_relay_cursor", "max_relay_token", "max_relay_url"]);
  if (!process.env.MAX_BOT_TOKEN && !s.bot_token) {
    console.error("MAX-бот: не задан токен. Укажите его в CRM → MAX-бот или в MAX_BOT_TOKEN.");
    process.exit(1);
  }
  if (s.bot_enabled !== "1") {
    console.warn("MAX-бот: выключен в настройках (включите тумблер в CRM → MAX-бот).");
  }
  marker = s.bot_marker ? Number(s.bot_marker) : undefined;

  // Long polling (MAX отдаёт события через GET /updates, пока нет активной webhook-подписки).
  // Историю при первом запуске пропускаем: отвечать на старые нажатия кнопок пачкой нельзя.
  if (!marker) {
    const skip = await maxUpdates(undefined, 0);
    if (!skip.ok) {
      console.error("MAX-бот: не удалось получить текущий маркер:", skip.status || "", skip.error || "request failed");
      process.exit(1);
    }
    marker = skip.data.marker;
    if (marker !== undefined) setSettings({ bot_marker: String(marker) });
    console.log(`MAX-бот: история пропущена, обрабатываю события с marker > ${marker}`);
  }

  const me = await maxMe();
  if (me.ok) {
    console.log(`MAX-бот запущен: ${me.data.name || me.data.username || me.data.user_id}`);
  } else {
    console.error("MAX-бот: не удалось проверить токен —", me.status || "", me.error || JSON.stringify(me.data));
  }

  console.log("Ожидаю события MAX через long polling… (Ctrl+C для остановки)");

  // Напоминания и просьбы об оценке — раз в 5 минут, без отдельного планировщика.
  let lastReminders = 0;
  const remindersTick = async () => {
    if (Date.now() - lastReminders < 5 * 60 * 1000) return;
    lastReminders = Date.now();
    try {
      const r = await runReminders();
      if (r.sent || r.failed) {
        console.log(`Напоминания: отправлено ${r.sent}, ошибок ${r.failed}`);
      }
    } catch (e) {
      console.error("Напоминания:", e instanceof Error ? e.message : e);
    }
  };

  // Очередь уведомлений: добираем то, что не ушло из-за сбоя сети или 429.
  let lastFlush = 0;
  const flushTick = async () => {
    if (Date.now() - lastFlush < 10 * 1000) return;
    lastFlush = Date.now();
    try {
      const r = await flushNotifications(20);
      if (r.sent || r.failed) {
        console.log(`Очередь MAX: отправлено ${r.sent}, ошибок ${r.failed}, осталось ${r.left}`);
      }
    } catch (e) {
      console.error("Очередь MAX:", e instanceof Error ? e.message : e);
    }
  };

  // Дайджесты владельцу (утро/неделя) и ежедневная копия базы — раз в минуту проверяем расписание.
  let lastHousekeeping = 0;
  const housekeepingTick = async () => {
    if (Date.now() - lastHousekeeping < 60 * 1000) return;
    lastHousekeeping = Date.now();
    try {
      await runDigest();
    } catch (e) {
      console.error("Дайджест:", e instanceof Error ? e.message : e);
    }
    try {
      const name = await maybeDailyBackup();
      if (name) console.log(`Резервная копия базы: ${name}`);
    } catch (e) {
      console.error("Резервная копия:", e instanceof Error ? e.message : e);
    }
  };

  let lastPollWrite = 0;
  while (running) {
    const enabled = readSettings(["bot_enabled"]).bot_enabled === "1";

    let processed = 0;
    const res = await maxUpdates(marker, 30);
    if (!res.ok) {
      console.error("MAX long polling:", res.status || "", res.error || "request failed");
      await sleep(5000);
      continue;
    }
    const updates = res.data.updates || [];
    for (const update of updates) {
      // Выключенный бот просто пропускает очередь, чтобы при включении не выполнять
      // старые нажатия кнопок пачкой.
      if (enabled) {
        try {
          await handleEvent(update);
          processed++;
        } catch (e) {
          console.error("Ошибка обработки события MAX:", e instanceof Error ? e.message : e);
        }
      }
    }
    if (res.data.marker !== undefined) {
      marker = res.data.marker;
      setSettings({ bot_marker: String(marker) });
    }
    // Пульс нужен странице бота, но писать в БД на каждой итерации незачем.
    if (Date.now() - lastPollWrite > 15000) {
      lastPollWrite = Date.now();
      setSettings({ bot_last_poll: localNow() });
    }
    await remindersTick();
    await flushTick();
    await housekeepingTick();
    await sleep(!enabled ? 3000 : processed > 0 ? 200 : 1000);
  }

  sqlite.close();
}

process.on("SIGINT", () => {
  running = false;
  console.log("\nОстановка бота…");
  setTimeout(() => process.exit(0), 300);
});
process.on("SIGTERM", () => {
  running = false;
  setTimeout(() => process.exit(0), 300);
});

main().catch((e) => {
  console.error("MAX-бот упал:", e);
  process.exit(1);
});
