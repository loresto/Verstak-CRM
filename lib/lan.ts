import "server-only";
import os from "node:os";
import dgram from "node:dgram";

/** Виртуальные адаптеры (VMware, Hyper-V, WSL) телефонам недоступны. */
const VIRTUAL = /vethernet|hyper-v|vmware|virtualbox|loopback|wsl|bluetooth|npcap|teredo|tailscale|zerotier|(^|\W)(tap|tun)\d*/i;

/**
 * Адрес, который система выбрала бы для выхода в интернет: именно он обычно
 * и есть адрес Wi-Fi/Ethernet. Пакеты не отправляются — только выбор маршрута.
 */
function routeAddress(): Promise<string | null> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (value: string | null) => {
      if (done) return;
      done = true;
      try {
        socket.close();
      } catch {
        /* сокет уже закрыт */
      }
      resolve(value);
    };

    const socket = dgram.createSocket("udp4");
    socket.on("error", () => finish(null));
    try {
      socket.connect(53, "8.8.8.8", () => {
        const address = socket.address()?.address;
        finish(address && address !== "0.0.0.0" ? address : null);
      });
    } catch {
      finish(null);
    }
    setTimeout(() => finish(null), 400);
  });
}

/**
 * Адреса, по которым CRM открывается с телефона в той же Wi-Fi сети.
 * Порт берём из текущего адреса страницы, чтобы ссылка совпадала с запущенным сервером.
 */
export async function lanUrls(port: number | string = 3100): Promise<string[]> {
  const clean = String(port).replace(/\D/g, "") || "3100";
  const primary = await routeAddress();
  const found: { address: string; virtual: boolean }[] = [];

  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family !== "IPv4" || net.internal || !net.address) continue;
      found.push({ address: net.address, virtual: VIRTUAL.test(name) });
    }
  }

  // Виртуальные адаптеры показываем только если реальных нет вовсе.
  const real = found.filter((f) => !f.virtual);
  const visible = real.length ? real : found;

  return [...new Set(visible.map((f) => f.address))]
    .sort((a, b) => (a === primary ? -1 : b === primary ? 1 : 0))
    .map((address) => `http://${address}:${clean}`);
}

/** Порт из заголовка Host: «192.168.1.5:3100» → 3100. */
export function portFromHost(host: string | null | undefined): string {
  const value = (host || "").trim();
  const idx = value.lastIndexOf(":");
  const port = idx >= 0 ? value.slice(idx + 1).replace(/\D/g, "") : "";
  return port || "3100";
}
