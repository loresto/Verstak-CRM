import "server-only";
import { sqlite } from "@/lib/db";

/** Мастер, которому можно выдать работу: активный пользователь с ролью «мастер». */
export function assignableMaster(id: number): { id: number; name: string } | null {
  const row = sqlite
    .prepare("SELECT id, name FROM users WHERE id = ? AND active = 1 AND role = 'master'")
    .get(id) as { id: number; name: string } | null;
  return row ?? null;
}

export function isAssignableMaster(id: number): boolean {
  return Boolean(assignableMaster(id));
}
