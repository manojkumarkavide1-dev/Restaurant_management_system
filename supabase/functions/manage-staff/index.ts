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

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: callerRoles } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id);
    const isSuperAdmin = (callerRoles ?? []).some((r) => r.role === "super_admin");
    const isAdmin = (callerRoles ?? []).some((r) => ["super_admin", "admin"].includes(r.role));

    const payload = await req.json();
    const { action } = payload;

    // Only Super Admin can manage general staff/roles; Admin can manage delivery agents
    if (action === "create_staff" || action === "update_role") {
      if (!isSuperAdmin && !(isAdmin && payload.role === "delivery_agent")) {
        return new Response(JSON.stringify({ error: "Only Super Admin can manage staff roles" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    if (action === "create_staff") {
      const { email, password, full_name, mobile, role, employee_code, designation, shift_name, vehicle_type, vehicle_registration } = payload;

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name, mobile },
      });

      if (createErr || !created.user) {
        return new Response(JSON.stringify({ error: createErr?.message ?? "Failed to create auth user" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const newUserId = created.user.id;

      await adminClient.from("profiles").upsert({
        id: newUserId,
        full_name,
        mobile,
        email,
        is_active: true,
      });

      await adminClient.from("user_roles").upsert(
        { user_id: newUserId, role, assigned_by: userData.user.id },
        { onConflict: "user_id,role" },
      );

      if (role !== "delivery_agent") {
        await adminClient.from("staff").upsert(
          {
            user_id: newUserId,
            employee_code: employee_code || `EMP-${Date.now().toString().slice(-4)}`,
            designation: designation || role,
            shift_name: shift_name || "General",
            is_active: true,
            created_by: userData.user.id,
          },
          { onConflict: "user_id" },
        );
      } else {
        await adminClient.from("delivery_agents").upsert({
          user_id: newUserId,
          full_name,
          mobile: mobile || "",
          email,
          vehicle_type: vehicle_type || "bike",
          vehicle_registration: vehicle_registration || "",
          is_active: true,
          is_available: true,
        });
      }

      await adminClient.from("audit_logs").insert({
        actor_id: userData.user.id,
        actor_role: isSuperAdmin ? "super_admin" : "admin",
        action: "staff_created",
        entity_type: "user_roles",
        entity_id: newUserId,
        after_data: { email, role, full_name },
      });

      return new Response(JSON.stringify({ user_id: newUserId, created: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "update_role") {
      const { user_id, role, enabled } = payload;
      if (enabled) {
        await adminClient.from("user_roles").upsert(
          { user_id, role, assigned_by: userData.user.id },
          { onConflict: "user_id,role" },
        );
      } else {
        await adminClient.from("user_roles").delete().eq("user_id", user_id).eq("role", role);
      }
      await adminClient.from("audit_logs").insert({
        actor_id: userData.user.id,
        actor_role: "super_admin",
        action: enabled ? "role_granted" : "role_revoked",
        entity_type: "user_roles",
        entity_id: user_id,
        after_data: { role, enabled },
      });
      return new Response(JSON.stringify({ updated: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Unsupported action" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
