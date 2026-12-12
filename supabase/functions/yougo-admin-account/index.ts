import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json(401, { error: "Authentication required" });
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json(500, { error: "Supabase server environment is not configured" });

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser();
  if (callerError || !callerData.user) return json(401, { error: "Invalid session" });
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: adminProfile, error: adminProfileError } = await adminClient.from("profiles")
    .select("account_role").eq("id", callerData.user.id).maybeSingle();
  if (adminProfileError) return json(500, { error: "Unable to verify administrator role" });
  if (adminProfile?.account_role !== "admin") return json(403, { error: "Administrator role required" });

  let body: { user_id?: string; action?: string; reason?: string };
  try { body = await req.json(); } catch { return json(400, { error: "Invalid JSON body" }); }
  const userId = body.user_id?.trim();
  const action = body.action;
  const reason = (body.reason ?? "").trim().slice(0, 1000);
  if (!userId || !["suspend", "reactivate"].includes(action ?? "")) return json(400, { error: "A user ID and a valid action are required" });
  if (userId === callerData.user.id) return json(400, { error: "You cannot change your own administrator account here" });
  const { data: targetProfile, error: targetError } = await adminClient.from("profiles")
    .select("id,account_role,full_name").eq("id", userId).maybeSingle();
  if (targetError) return json(500, { error: "Unable to load target account" });
  if (!targetProfile) return json(404, { error: "Account not found" });
  if (targetProfile.account_role !== "passenger") return json(403, { error: "Only passenger accounts can be managed here; driver and administrator accounts are protected" });

  const { data: beforeData, error: beforeError } = await adminClient.auth.admin.getUserById(userId);
  if (beforeError || !beforeData.user) return json(404, { error: "Authentication account not found" });
  const beforeBannedUntil = beforeData.user.banned_until ?? null;
  const wasBanned = !!beforeBannedUntil && new Date(beforeBannedUntil).getTime() > Date.now();
  const nextBanned = action === "suspend";
  if (wasBanned === nextBanned) return json(200, { success: true, changed: false, status: nextBanned ? "suspended" : "active" });
  const { data: updatedData, error: updateError } = await adminClient.auth.admin.updateUserById(userId, {
    ban_duration: nextBanned ? "876000h" : "none",
  });
  if (updateError || !updatedData.user) return json(500, { error: updateError?.message ?? "Unable to update account access" });

  let sessionWarning: string | null = null;
  if (nextBanned) {
    const { error: revokeError } = await adminClient.auth.admin.signOut(userId);
    if (revokeError) sessionWarning = "The account was banned, but existing refresh sessions could not all be revoked.";
  }
  const { error: auditError } = await adminClient.from("admin_audit_logs").insert({
    actor_user_id: callerData.user.id,
    action: nextBanned ? "client_account_suspended" : "client_account_reactivated",
    entity_type: "client_account",
    entity_id: userId,
    previous_data: { account_status: wasBanned ? "suspended" : "active", banned_until: beforeBannedUntil },
    new_data: { account_status: nextBanned ? "suspended" : "active", banned_until: updatedData.user.banned_until ?? null },
    reason: reason || null,
  });
  if (auditError) return json(200, { success: true, changed: true, status: nextBanned ? "suspended" : "active", audit_warning: "The account was updated but the audit entry could not be written", session_warning: sessionWarning });
  return json(200, { success: true, changed: true, status: nextBanned ? "suspended" : "active", session_warning: sessionWarning });
});
