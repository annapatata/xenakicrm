// Order money math and labels, shared by the order form (browser), the server actions and the
// Excel importer. Amounts are computed in cents so totals never drift by a cent.
import type { OrderStatus, PaymentMethod, SaleType } from "@/generated/prisma/enums";

export const DEFAULT_VAT_RATE = 0.24;

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  QUOTE: "Προσφορά",
  CONFIRMED: "Σε παραγωγή",
  READY: "Έτοιμη",
  SHIPPED: "Απεστάλη",
  CANCELLED: "Ακυρώθηκε",
};

// Quotes and cancelled orders are not sales: they don't count in totals or amounts due
export const OPEN_ORDER_STATUSES: OrderStatus[] = ["CONFIRMED", "READY"];
export const SALE_STATUSES: OrderStatus[] = ["CONFIRMED", "READY", "SHIPPED"];

export const SALE_TYPE_LABELS: Record<SaleType, string> = {
  WHOLESALE: "Χονδρική",
  RETAIL: "Λιανική",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  BANK: "Τράπεζα",
  CASH: "Μετρητά",
  CARD: "Κάρτα",
  OTHER: "Άλλο",
};

export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

// quantity × unit price × (1 − discount), VAT excluded
export function lineTotalCents(quantity: number, unitPrice: number, discount: number): number {
  return Math.round(quantity * toCents(unitPrice) * (1 - discount));
}

export function orderTotalsCents(lineCents: number[], vatRate: number) {
  const net = lineCents.reduce((sum, c) => sum + c, 0);
  const vat = Math.round(net * vatRate);
  return { net, vat, total: net + vat };
}

export function depositCents(totalCents: number, percent: number): number {
  return Math.round((totalCents * percent) / 100);
}
