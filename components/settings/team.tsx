"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, Plus, UserX, UserCheck, Pencil } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { createUser, setUserActive, resetUserPassword, updateUser } from "@/app/(app)/settings/actions";
import { MASTER_COLORS } from "@/lib/theme";

export function AddUserDialog() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setError(null); }}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" /> Сотрудник
        </Button>
      </DialogTrigger>
      <DialogContent title="Новый сотрудник" description="Логин и пароль для входа в CRM">
        <form
          action={(fd) =>
            start(async () => {
              const res = await createUser(fd);
              if (!res.ok) return setError(res.error || "Не создался");
              toast.success("Сотрудник добавлен");
              setOpen(false);
              router.refresh();
            })
          }
          className="space-y-4"
        >
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
            <Field label="Имя">
              <Input name="name" required placeholder="Иван Петров" autoFocus />
            </Field>
            <Field label="Роль">
              <Select name="role" defaultValue="master">
                <option value="master">Мастер</option>
                <option value="manager">Приёмщик</option>
                <option value="admin">Администратор</option>
              </Select>
            </Field>
            <Field label="Логин">
              <Input name="login" required placeholder="ivan" autoCapitalize="none" />
            </Field>
            <Field label="Пароль">
              <Input name="password" required minLength={4} placeholder="минимум 4 символа" />
            </Field>
          </div>
          <Field label="Телефон">
            <Input name="phone" placeholder="+7 900 000-00-00" />
          </Field>
          {error ? <p role="alert" className="form-error">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Отмена</Button>
            <Button type="submit" disabled={pending}>{pending ? "Создаём…" : "Добавить"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export type TeamUser = {
  id: number;
  name: string;
  login: string;
  role: "admin" | "manager" | "master";
  phone: string | null;
  color: string;
  active: number;
  payPercent: number;
};

const COLORS = MASTER_COLORS;

export function EditUserDialog({ user }: { user: TeamUser }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setError(null); }}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" title="Редактировать сотрудника">
          <Pencil className="size-3.5" />
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Редактировать сотрудника"
        description={`${user.name} · ${user.login}`}
      >
        <form
          action={(fd) =>
            start(async () => {
              const res = await updateUser(user.id, fd);
              if (!res.ok) return setError(res.error || "Не сохранилось");
              toast.success("Данные сотрудника обновлены");
              setOpen(false);
              router.refresh();
            })
          }
          className="space-y-4"
        >
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
            <Field label="Имя">
              <Input name="name" defaultValue={user.name} required autoFocus />
            </Field>
            <Field label="Роль">
              <Select name="role" defaultValue={user.role}>
                <option value="master">Мастер</option>
                <option value="manager">Приёмщик</option>
                <option value="admin">Администратор</option>
              </Select>
            </Field>
            <Field label="Логин">
              <Input name="login" defaultValue={user.login} required autoCapitalize="none" />
            </Field>
            <Field label="Телефон">
              <Input name="phone" defaultValue={user.phone ?? ""} placeholder="+7 900 000-00-00" />
            </Field>
            <Field
              label="Зарплата, % от работ"
              hint="Доля мастера от стоимости выполненных работ"
            >
              <Input
                name="pay_percent"
                type="number"
                min={0}
                max={100}
                step={0.5}
                defaultValue={user.payPercent || 0}
                disabled={user.role !== "master"}
              />
            </Field>
          </div>
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
            <Field label="Новый пароль" hint="Оставьте пустым, чтобы не менять">
              <Input name="password" type="password" minLength={4} autoComplete="new-password" placeholder="••••••••" />
            </Field>
            <Field label="Цвет в календаре">
              <div className="flex h-10 items-center gap-2.5">
                {COLORS.map((c) => (
                  <label key={c} className="cursor-pointer" title={c}>
                    <input
                      type="radio"
                      name="color"
                      value={c}
                      defaultChecked={user.color === c}
                      className="peer sr-only"
                    />
                    <span
                      className="block size-7 rounded-full ring-2 ring-transparent ring-offset-2 transition peer-checked:ring-ink/40"
                      style={{ background: c }}
                    />
                  </label>
                ))}
              </div>
            </Field>
          </div>

          {error ? (
            <p role="alert" className="form-error">{error}</p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Отмена</Button>
            <Button type="submit" disabled={pending}>{pending ? "Сохраняем…" : "Сохранить"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UserActions({ user }: { user: TeamUser }) {
  const { id, active, name } = user;
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <div className="flex items-center justify-end gap-1">
      <EditUserDialog user={user} />
      <Button
        variant="ghost"
        size="icon"
        title="Сбросить пароль"
        disabled={pending}
        onClick={() => {
          const pwd = prompt(`Новый пароль для ${name} (от 8 символов):`);
          if (!pwd) return;
          start(async () => {
            const res = await resetUserPassword(id, pwd);
            if (!res.ok) { toast.error(res.error || "Не получилось"); return; }
            toast.success("Пароль изменён");
          });
        }}
      >
        <KeyRound className="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        title={active ? "Отключить" : "Включить"}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await setUserActive(id, !active);
            if (!res.ok) { toast.error(res.error || "Не получилось"); return; }
            toast.success(active ? "Доступ отключён" : "Доступ включён");
            router.refresh();
          })
        }
      >
        {active ? <UserX className="size-3.5" /> : <UserCheck className="size-3.5" />}
      </Button>
    </div>
  );
}
