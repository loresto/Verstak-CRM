import OpenAI from "openai";
import { readSettings } from "@/lib/settings";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

type AiConfig = {
  baseURL: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  keepAlive: string;
};

function config(): AiConfig {
  const s = readSettings(["ai_base_url", "ai_model", "ai_key", "ai_timeout", "ai_keep_alive"]);
  return {
    baseURL: process.env.AI_BASE_URL || s.ai_base_url || "http://127.0.0.1:11434/v1",
    apiKey: process.env.AI_API_KEY || s.ai_key || "ollama",
    model: process.env.AI_MODEL || s.ai_model || "qwen3.5:2b",
    timeoutMs: Math.max(10, Number(s.ai_timeout) || 90) * 1000,
    keepAlive: s.ai_keep_alive || "10m",
  };
}

export function aiInfo() {
  const c = config();
  return { baseURL: c.baseURL, model: c.model };
}

/** Локальная Ollama: у неё есть native /api/chat с выключением «размышлений». */
function ollamaRoot(baseURL: string): string | null {
  try {
    const u = new URL(baseURL);
    const isOllama =
      u.port === "11434" ||
      /ollama/i.test(u.hostname) ||
      (/(127\.0\.0\.1|localhost)/.test(u.hostname) && /\/v1\/?$/.test(u.pathname));
    if (!isOllama) return null;
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

async function ollamaChat(
  c: AiConfig,
  root: string,
  messages: ChatMessage[],
  opts: { temperature?: number; maxTokens?: number }
): Promise<string | null> {
  const body: Record<string, unknown> = {
    model: c.model,
    messages,
    stream: false,
    // qwen3.5 по умолчанию тратит весь лимит на reasoning и возвращает пустой ответ.
    think: false,
    keep_alive: c.keepAlive,
    options: {
      temperature: opts.temperature ?? 0.3,
      num_predict: opts.maxTokens ?? 600,
    },
  };

  async function call(payload: Record<string, unknown>) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), c.timeoutMs);
    try {
      const res = await fetch(`${root}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`Ollama ${res.status}: ${text.slice(0, 200)}`);
      return JSON.parse(text) as {
        message?: { content?: string; thinking?: string };
        error?: string;
      };
    } finally {
      clearTimeout(timer);
    }
  }

  let data: Awaited<ReturnType<typeof call>>;
  try {
    data = await call(body);
  } catch (e) {
    // Старая сборка Ollama может не знать поле think — повторяем без него.
    if (/think/i.test(e instanceof Error ? e.message : String(e))) {
      const { think: _think, ...withoutThink } = body;
      data = await call(withoutThink);
    } else {
      throw e;
    }
  }

  if (data.error) throw new Error(data.error);
  return (data.message?.content || "").trim() || null;
}

/** Ответ модели; null — если ИИ недоступен (бот тогда отвечает по правилам). */
export async function askAI(
  messages: ChatMessage[],
  opts: { temperature?: number; maxTokens?: number } = {}
) {
  const c = config();
  const root = ollamaRoot(c.baseURL);
  try {
    if (root) return await ollamaChat(c, root, messages, opts);

    const client = new OpenAI({
      baseURL: c.baseURL,
      apiKey: c.apiKey,
      timeout: c.timeoutMs,
      maxRetries: 1,
    });
    const res = await client.chat.completions.create({
      model: c.model,
      messages,
      temperature: opts.temperature ?? 0.3,
      max_tokens: opts.maxTokens ?? 600,
    });
    return res.choices[0]?.message?.content?.trim() || null;
  } catch (e) {
    console.error("AI:", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function aiPing(): Promise<{ ok: boolean; model: string; error?: string }> {
  const c = config();
  const root = ollamaRoot(c.baseURL);
  try {
    if (root) {
      const tags = await fetch(`${root}/api/tags`, { signal: AbortSignal.timeout(6000) });
      if (!tags.ok) throw new Error(`Ollama ${tags.status}`);
      const data = (await tags.json()) as { models?: { name?: string }[] };
      const names = (data.models || []).map((m) => m.name || "");
      if (!names.some((n) => n === c.model || n.startsWith(c.model))) {
        throw new Error(`Модель ${c.model} не найдена. Доступны: ${names.join(", ") || "нет"}`);
      }
      const answer = await ollamaChat(
        { ...c, timeoutMs: 60_000 },
        root,
        [{ role: "user", content: "Ответь одним словом: работает" }],
        { maxTokens: 40, temperature: 0 }
      );
      if (!answer) throw new Error("Модель не вернула текст");
      return { ok: true, model: c.model };
    }

    const client = new OpenAI({
      baseURL: c.baseURL,
      apiKey: c.apiKey,
      timeout: 20_000,
      maxRetries: 0,
    });
    const res = await client.chat.completions.create({
      model: c.model,
      messages: [{ role: "user", content: "ping" }],
      max_tokens: 16,
    });
    return { ok: Boolean(res.choices?.length), model: c.model };
  } catch (e) {
    return { ok: false, model: c.model, error: e instanceof Error ? e.message : "нет связи" };
  }
}
