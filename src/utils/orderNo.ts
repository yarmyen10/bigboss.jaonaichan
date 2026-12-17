// Order numbers are display only (ORD-008889 = order id 8889): no number is stored. The PHP twin is Orders_List_API in the child theme.
export const ORDER_NO_PREFIX = "ORD-";
export const ORDER_NO_DIGITS = 6;

export const formatOrderNo = (id: number | string): string => ORDER_NO_PREFIX + String(id).padStart(ORDER_NO_DIGITS, "0");
