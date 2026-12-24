import { useBranding } from "@/context/BrandingContext";
import { formatCurrency, formatDateTime } from "@/utils/formatters";
import type { Order } from "@/types/domain";

/** Printable 80mm thermal / counter receipt layout. */
export function PrintReceipt({ order }: { order: Order }) {
  const { settings } = useBranding();
  const sym = settings.currency_symbol;
  const code = settings.currency_code;

  return (
    <div className="mx-auto max-w-[320px] rounded-lg border bg-white p-4 font-mono text-xs text-black print:border-none print:p-0">
      <div className="text-center">
        <div className="text-base font-bold uppercase">{settings.name}</div>
        <div className="text-[11px]">{settings.address}</div>
        <div className="text-[11px]">Tel: {settings.contact_number}</div>
      </div>

      <hr className="my-2 border-dashed border-gray-400" />

      <div className="flex justify-between">
        <span>Order: {order.order_number}</span>
        <span className="font-bold">Token: {order.token_number}</span>
      </div>
      <div>Date: {formatDateTime(order.created_at, settings.timezone)}</div>
      <div>
        Type: {order.order_type.replace("_", " ").toUpperCase()}
        {order.table_number ? ` (Table ${order.table_number})` : ""}
      </div>
      <div>Customer: {order.guest_name}</div>
      {order.guest_phone && <div>Phone: {order.guest_phone}</div>}

      <hr className="my-2 border-dashed border-gray-400" />

      <table className="w-full">
        <thead>
          <tr className="border-b border-dashed border-gray-400 text-left">
            <th className="py-1">Item</th>
            <th className="py-1 text-right">Qty</th>
            <th className="py-1 text-right">Amt</th>
          </tr>
        </thead>
        <tbody>
          {(order.order_items ?? []).map((it) => (
            <tr key={it.id}>
              <td className="py-1 pr-1">
                <div>{it.food_name}</div>
                {it.customizations?.length > 0 && (
                  <div className="text-[10px] text-gray-600">
                    +{it.customizations.map((c) => c.option_name).join(", ")}
                  </div>
                )}
              </td>
              <td className="py-1 text-right align-top">{it.quantity}</td>
              <td className="py-1 text-right align-top">
                {formatCurrency(it.item_total, sym, code)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <hr className="my-2 border-dashed border-gray-400" />

      <div className="space-y-0.5">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{formatCurrency(order.subtotal, sym, code)}</span>
        </div>
        {order.discount_amount > 0 && (
          <div className="flex justify-between">
            <span>Discount</span>
            <span>-{formatCurrency(order.discount_amount, sym, code)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Tax ({settings.tax_rate_percent}%)</span>
          <span>{formatCurrency(order.tax_amount, sym, code)}</span>
        </div>
        {order.delivery_charge > 0 && (
          <div className="flex justify-between">
            <span>Delivery</span>
            <span>{formatCurrency(order.delivery_charge, sym, code)}</span>
          </div>
        )}
        <div className="flex justify-between border-t border-dashed border-gray-400 pt-1 text-sm font-bold">
          <span>TOTAL</span>
          <span>{formatCurrency(order.total_amount, sym, code)}</span>
        </div>
        <div className="flex justify-between text-[11px]">
          <span>Paid ({order.payment_method.toUpperCase()})</span>
          <span>{formatCurrency(order.amount_paid, sym, code)}</span>
        </div>
      </div>

      <hr className="my-2 border-dashed border-gray-400" />
      <div className="text-center text-[11px]">Thank you! Visit Again.</div>
    </div>
  );
}
