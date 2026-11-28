import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { listClientOptions, listMasters, listParts, listServices } from "@/lib/queries";
import { NewOrderForm } from "@/components/orders/new-order-form";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";

export default async function NewOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string }>;
}) {
  const sp = await searchParams;
  const clients = listClientOptions();
  const masters = listMasters();
  const services = listServices(true);
  const parts = listParts(true);

  return (
    <div>
      <Link
        href="/orders"
        className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Все наряды
      </Link>
      <PageHeader
        title="Новый заказ-наряд"
        subtitle="Работы, запчасти, сумма и мастер — всё в одном экране"
      />
      <NewOrderForm
        clients={clients}
        masters={masters.map((m) => ({ id: m.id, name: m.name, color: m.color }))}
        services={services.map((s) => ({
          id: s.id,
          name: s.name,
          price: s.price,
          category: s.category,
          subcategory: s.subcategory,
        }))}
        parts={parts.map((p) => ({ id: p.id, name: p.name, price: p.price, cost: p.cost, stock: p.stock }))}
        initialClientId={Number(sp.client) || undefined}
      />
    </div>
  );
}
