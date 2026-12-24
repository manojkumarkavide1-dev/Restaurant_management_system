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
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const rzpKeyId = Deno.env.get("RAZORPAY_KEY_ID");
    const rzpKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET");

    if (!rzpKeyId || !rzpKeySecret) {
      return new Response(
        JSON.stringify({ error: "Razorpay credentials are not configured on the server" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: "Unauthorized user" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { order_id } = await req.json();
    if (!order_id) {
      return new Response(JSON.stringify({ error: "order_id is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: order, error: orderErr } = await adminClient
      .from("orders")
      .select("id, order_number, customer_id, total_amount, amount_paid, payment_status")
      .eq("id", order_id)
      .single();

    if (orderErr || !order) {
      return new Response(JSON.stringify({ error: "Order not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify caller owns the order or is staff
    const { data: roles } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id);
    const isStaff = (roles ?? []).some((r) =>
      ["super_admin", "admin", "cashier"].includes(r.role),
    );

    if (order.customer_id !== userData.user.id && !isStaff) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: settings } = await adminClient
      .from("restaurant_settings")
      .select("currency_code")
      .eq("id", 1)
      .single();

    const currency = settings?.currency_code ?? "INR";
    const balanceDue = Math.max(0, Number(order.total_amount) - Number(order.amount_paid));
    if (balanceDue <= 0) {
      return new Response(JSON.stringify({ error: "Order is already paid" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const amountSubunits = Math.round(balanceDue * 100);
    const basicAuth = btoa(`${rzpKeyId}:${rzpKeySecret}`);

    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountSubunits,
        currency,
        receipt: order.order_number,
        notes: { order_id: order.id },
      }),
    });

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok) {
      return new Response(JSON.stringify({ error: rzpData.error?.description ?? "Razorpay error" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await adminClient.from("payment_transactions").insert({
      order_id: order.id,
      gateway: "razorpay",
      gateway_order_id: rzpData.id,
      amount: balanceDue,
      currency,
      status: "pending",
      raw_payload: rzpData,
    });

    return new Response(
      JSON.stringify({
        razorpay_order_id: rzpData.id,
        amount: amountSubunits,
        currency,
        key_id: rzpKeyId,
        order_number: order.order_number,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
