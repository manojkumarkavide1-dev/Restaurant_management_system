import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const rzpKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET");
    if (!rzpKeySecret) {
      return new Response(JSON.stringify({ error: "Missing Razorpay secret" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();
    if (!order_id || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return new Response(JSON.stringify({ error: "Missing payment verification fields" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const expectedSig = await hmacSha256Hex(
      rzpKeySecret,
      `${razorpay_order_id}|${razorpay_payment_id}`,
    );

    if (!timingSafeEqualHex(expectedSig, String(razorpay_signature))) {
      return new Response(JSON.stringify({ error: "Invalid payment signature" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: tx } = await adminClient
      .from("payment_transactions")
      .select("id, amount, status")
      .eq("gateway_order_id", razorpay_order_id)
      .single();

    if (!tx) {
      return new Response(JSON.stringify({ error: "Transaction record not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (tx.status === "successful") {
      return new Response(JSON.stringify({ verified: true, already_processed: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await adminClient
      .from("payment_transactions")
      .update({
        gateway_payment_id: razorpay_payment_id,
        gateway_signature: razorpay_signature,
        status: "successful",
      })
      .eq("id", tx.id);

    const { data: order } = await adminClient
      .from("orders")
      .select("id, total_amount, amount_paid")
      .eq("id", order_id)
      .single();

    if (order) {
      const newPaid = Math.min(Number(order.total_amount), Number(order.amount_paid) + Number(tx.amount));
      const newPayStatus = newPaid >= Number(order.total_amount) ? "successful" : "partially_paid";

      await adminClient.from("order_payments").insert({
        order_id,
        payment_method: "razorpay",
        amount: tx.amount,
        status: "successful",
        reference_number: razorpay_payment_id,
        collected_at: new Date().toISOString(),
        notes: "Verified via Razorpay signature",
      });

      await adminClient
        .from("orders")
        .update({
          amount_paid: newPaid,
          payment_status: newPayStatus,
          payment_method: "razorpay",
        })
        .eq("id", order_id);

      await adminClient.from("notifications").insert({
        target_role: "admin",
        title: "Payment Received",
        message: `Online payment (${razorpay_payment_id}) confirmed for order.`,
        link: "/admin/payments",
        metadata: { order_id },
      });
    }

    return new Response(JSON.stringify({ verified: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
