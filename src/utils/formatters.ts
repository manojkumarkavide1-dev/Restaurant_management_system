import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { Order, RestaurantSettings } from "@/types/domain";

/** Format money using restaurant's currency code/symbol. */
export function formatCurrency(
  amount: number,
  symbol = "₹",
  currencyCode = "INR",
): string {
  const num = Number(amount || 0);
  try {
    return new Intl.NumberFormat(currencyCode === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${symbol}${num.toFixed(2)}`;
  }
}

/** Format timestamp into restaurant's local timezone (defaults to Asia/Kolkata). */
export function formatDateTime(
  iso: string | null | undefined,
  timezone = "Asia/Kolkata",
): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: timezone,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

/** Get current YYYY-MM-DD in Asia/Kolkata (or configured timezone). */
export function getLocalDateString(timezone = "Asia/Kolkata"): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** Export arbitrary array of flat objects to a downloaded CSV file. */
export function exportToCsv(filename: string, rows: Record<string, unknown>[]): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: unknown) => {
    const s = String(val ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    headers.map(escape).join(","),
    ...rows.map((row) => headers.map((h) => escape(row[h])).join(",")),
  ].join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename.endsWith(".csv") ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Generate and download a clean PDF Tax Invoice for any order. */
export function downloadOrderInvoicePdf(
  order: Order,
  settings: RestaurantSettings,
): void {
  const doc = new jsPDF();
  const sym = settings.currency_symbol || "₹";
  const code = settings.currency_code || "INR";

  doc.setFontSize(18);
  doc.text(settings.name, 14, 18);
  doc.setFontSize(9);
  doc.text(settings.address, 14, 24);
  doc.text(`Phone: ${settings.contact_number}  |  Email: ${settings.email}`, 14, 29);

  doc.setDrawColor(217, 93, 36);
  doc.line(14, 33, 196, 33);

  doc.setFontSize(12);
  doc.text(`INVOICE #${order.order_number}`, 14, 41);
  doc.setFontSize(9);
  doc.text(`Token: ${order.token_number}`, 140, 41);
  doc.text(`Date: ${formatDateTime(order.created_at, settings.timezone)}`, 14, 47);
  doc.text(`Type: ${order.order_type.replace("_", " ").toUpperCase()} (${order.order_source})`, 14, 52);
  doc.text(`Customer: ${order.guest_name}${order.guest_phone ? ` (${order.guest_phone})` : ""}`, 14, 57);
  if (order.table_number) {
    doc.text(`Table: ${order.table_number}`, 140, 47);
  }
  doc.text(`Payment: ${order.payment_method.toUpperCase()} (${order.payment_status.replace("_", " ")})`, 140, 52);

  const items = order.order_items ?? [];
  autoTable(doc, {
    startY: 64,
    head: [["Item", "Unit Price", "Qty", "Total"]],
    body: items.map((it) => [
      `${it.food_name}${
        it.customizations?.length
          ? ` (+${it.customizations.map((c) => c.option_name).join(", ")})`
          : ""
      }`,
      formatCurrency(it.purchased_unit_price + it.customization_total, sym, code),
      String(it.quantity),
      formatCurrency(it.item_total, sym, code),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [217, 93, 36] },
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFontSize(10);
  doc.text(`Subtotal: ${formatCurrency(order.subtotal, sym, code)}`, 135, finalY);
  if (order.discount_amount > 0) {
    doc.text(`Discount: -${formatCurrency(order.discount_amount, sym, code)}`, 135, finalY + 5);
  }
  doc.text(`Tax (${settings.tax_rate_percent}%): ${formatCurrency(order.tax_amount, sym, code)}`, 135, finalY + 10);
  if (order.delivery_charge > 0) {
    doc.text(`Delivery: ${formatCurrency(order.delivery_charge, sym, code)}`, 135, finalY + 15);
  }
  doc.setFontSize(12);
  doc.text(`Grand Total: ${formatCurrency(order.total_amount, sym, code)}`, 135, finalY + 22);

  doc.setFontSize(8);
  doc.text("Thank you for dining & ordering with us!", 14, finalY + 32);

  doc.save(`invoice-${order.order_number}.pdf`);
}
