import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  try {
    const webhookSecret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    if (!webhookSecret) {
      return new Response("Webhook secret not configured", { status: 500 });
    }

    const rawBody = await req.text();
    const signature = req.headers.get("x-razorpay-signature") ?? "";
    const expected = await hmacSha256Hex(webhookSecret, rawBody);

    if (expected !== signature) {
      return new Response("Invalid webhook signature", { status: 400 });
    }

    const event = JSON.parse(rawBody);
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const paymentEntity = event.payload?.payment?.entity;
    const refundEntity = event.payload?.refund?.entity;

    if (event.event === "payment.captured" && paymentEntity) {
      const gwOrderId = paymentEntity.order_id;
      const gwPaymentId = paymentEntity.id;

      const { data: tx } = await adminClient
        .from("payment_transactions")
        .select("id, order_id, amount, status")
        .eq("gateway_order_id", gwOrderId)
        .single();

      if (tx && tx.status !== "successful") {
        await adminClient
          .from("payment_transactions")
          .update({ gateway_payment_id: gwPaymentId, status: "successful", raw_payload: event })
          .eq("id", tx.id);

        await adminClient.from("order_payments").insert({
          order_id: tx.order_id,
          payment_method: "razorpay",
          amount: tx.amount,
          status: "successful",
          reference_number: gwPaymentId,
          collected_at: new Date().toISOString(),
          notes: "Captured via Razorpay webhook",
        });

        await adminClient
          .from("orders")
          .update({ payment_status: "successful", amount_paid: tx.amount })
          .eq("id", tx.order_id);
      }
    } else if (event.event === "payment.failed" && paymentEntity) {
      await adminClient
        .from("payment_transactions")
        .update({
          status: "failed",
          failure_reason: paymentEntity.error_description ?? "Payment failed",
          raw_payload: event,
        })
        .eq("gateway_order_id", paymentEntity.order_id);
    } else if (event.event === "refund.processed" && refundEntity) {
      await adminClient
        .from("payment_refunds")
        .update({ status: "processed" })
        .eq("gateway_refund_id", refundEntity.id);
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), { status: 500 });
  }
});
