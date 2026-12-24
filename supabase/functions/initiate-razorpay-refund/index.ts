import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const rzpKeyId = Deno.env.get("RAZORPAY_KEY_ID");
    const rzpKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET");

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);
    const { data: roles } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id);

    const isAllowed = (roles ?? []).some((r) => ["super_admin", "admin"].includes(r.role));
    if (!isAllowed) {
      return new Response(JSON.stringify({ error: "Forbidden: admin only" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { order_id, amount, reason } = await req.json();
    if (!order_id || !amount || Number(amount) <= 0 || !reason) {
      return new Response(JSON.stringify({ error: "order_id, positive amount, and reason are required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: order } = await adminClient
      .from("orders")
      .select("id, total_amount, amount_paid, payment_status")
      .eq("id", order_id)
      .single();

    if (!order || Number(amount) > Number(order.amount_paid)) {
      return new Response(JSON.stringify({ error: "Refund exceeds paid amount" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: tx } = await adminClient
      .from("payment_transactions")
      .select("id, gateway, gateway_payment_id")
      .eq("order_id", order_id)
      .eq("status", "successful")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let gatewayRefundId: string | null = null;
    let refundStatus: "initiated" | "processed" = "processed";

    if (tx?.gateway === "razorpay" && tx.gateway_payment_id && rzpKeyId && rzpKeySecret) {
      const basicAuth = btoa(`${rzpKeyId}:${rzpKeySecret}`);
      const rzpRes = await fetch(
        `https://api.razorpay.com/v1/payments/${tx.gateway_payment_id}/refund`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${basicAuth}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            amount: Math.round(Number(amount) * 100),
            notes: { reason, order_id },
          }),
        },
      );
      const rzpData = await rzpRes.json();
      if (!rzpRes.ok) {
        return new Response(JSON.stringify({ error: rzpData.error?.description ?? "Razorpay refund failed" }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      gatewayRefundId = rzpData.id;
      refundStatus = rzpData.status === "processed" ? "processed" : "initiated";
    }

    await adminClient.from("payment_refunds").insert({
      order_id,
      transaction_id: tx?.id ?? null,
      gateway_refund_id: gatewayRefundId,
      amount: Number(amount),
      reason,
      status: refundStatus,
      initiated_by: userData.user.id,
    });

    const newPayStatus =
      Number(amount) >= Number(order.amount_paid) ? "refunded" : "partially_refunded";

    await adminClient
      .from("orders")
      .update({ payment_status: newPayStatus })
      .eq("id", order_id);

    await adminClient.from("audit_logs").insert({
      actor_id: userData.user.id,
      actor_role: "admin",
      action: "refund_issued",
      entity_type: "orders",
      entity_id: order_id,
      after_data: { amount, reason, gatewayRefundId, newPayStatus },
    });

    return new Response(JSON.stringify({ refunded: true, status: newPayStatus }), {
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
