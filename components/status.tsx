import { Badge } from "@/components/ui/badge";
import { BOOKING_STATUSES, ORDER_STATUSES } from "@/lib/constants";

export function OrderStatusBadge({ status }: { status: string }) {
  const s = ORDER_STATUSES[status as keyof typeof ORDER_STATUSES];
  return (
    <Badge tone={s?.tone ?? "slate"} dot>
      {s?.label ?? status}
    </Badge>
  );
}

export function BookingStatusBadge({ status }: { status: string }) {
  const s = BOOKING_STATUSES[status as keyof typeof BOOKING_STATUSES];
  return (
    <Badge tone={s?.tone ?? "slate"} dot>
      {s?.label ?? status}
    </Badge>
  );
}
