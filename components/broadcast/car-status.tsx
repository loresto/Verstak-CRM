"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Send, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { OrderStatusBadge } from "@/components/status";
import { Empty } from "@/components/empty";
import { sendCarStatus } from "@/app/(app)/broadcast/actions";
import { money } from "@/lib/utils";

type Car = {
  order_id: number;
  number: string;
  status: string;
  client_id: number | null;
  client_name: string | null;
  phone: string | null;
  max_user_id: string | null;
  plate: string | null;
  car: string | null;
  total: number;
};

function RowAction({ car }: { car: Car }) {
  const [pending, start] = useTransition();
  const router = useRouter();

  if (!car.max_user_id) {
    return <span className="text-[11.5px] text-muted">нет привязки к MAX</span>;
  }
  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await sendCarStatus(car.order_id);
          if (!res.ok) {
            toast.error(res.error || "Не отправилось");
            return;
          }
          toast.success("Статус отправлен клиенту");
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
      {pending ? "Отправляем…" : "Статус"}
    </Button>
  );
}

export function CarsInWork({ cars }: { cars: Car[] }) {
  return (
    <Card>
      <div className="p-5 pb-3">
        <h2 className="text-[15px] font-semibold">Статусы машин</h2>
        <p className="text-[12.5px] text-muted">
          Что сейчас в работе. Кнопка отправляет клиенту статус, номер наряда и сумму.
        </p>
      </div>
      {cars.length === 0 ? (
        <Empty title="Машин в работе нет" hint="Как только появится наряд, он будет здесь." />
      ) : (
        <Table>
          <THead>
            <tr>
              <th>Наряд</th>
              <th>Клиент</th>
              <th>Автомобиль</th>
              <th>Статус</th>
              <th className="text-right">К оплате</th>
              <th className="w-[130px]" />
            </tr>
          </THead>
          <TBody>
            {cars.map((c) => (
              <Row key={c.order_id}>
                <td>
                  <Link href={`/orders/${c.order_id}`} className="font-mono text-[12px] font-medium hover:text-brand">
                    {c.number}
                  </Link>
                </td>
                <td className="text-[12.5px]">
                  {c.client_id ? (
                    <Link href={`/clients/${c.client_id}`} className="hover:text-brand">
                      {c.client_name || "—"}
                    </Link>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="text-[12.5px]">
                  <span className="font-mono">{c.plate || "—"}</span>
                  <span className="ml-1.5 text-muted">{c.car?.replace(c.plate || "", "").trim()}</span>
                </td>
                <td>
                  <OrderStatusBadge status={c.status} />
                </td>
                <td className="whitespace-nowrap text-right text-[12.5px] tabular-nums">{money(c.total)}</td>
                <td className="text-right">
                  <RowAction car={c} />
                </td>
              </Row>
            ))}
          </TBody>
        </Table>
      )}
    </Card>
  );
}
