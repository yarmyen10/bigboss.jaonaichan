import Badge, { BadgeVariant } from "../ui/badge/Badge";
import { getOrderStatusDisplay } from "../../config/orderStatus.jaonaichan";

interface Props {
  order: Parameters<typeof getOrderStatusDisplay>[0];
  variant?: BadgeVariant;
}

/** Order status as admins see it (display group name) + "กำลังตรวจสอบสลิป" while a slip waits for verification. */
export default function OrderStatusBadge({ order, variant = "light" }: Props) {
  const d = getOrderStatusDisplay(order);
  return (
    <span className="inline-flex flex-col items-start gap-1" data-status-group={d.key}>
      <Badge variant={variant} color={d.color} size="sm">{d.text}</Badge>
      {d.verifying && (
        <span className="text-theme-xs text-gray-500 dark:text-gray-400">กำลังตรวจสอบสลิป</span>
      )}
    </span>
  );
}
