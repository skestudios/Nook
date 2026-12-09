import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Creates a confirmed account for username + password. Optional invite code lives in app_settings.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { username, password, display, invite } = await req.json();
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: s } = await admin.from("app_settings").select("value").eq("key", "invite_code").maybeSingle();
    const code = (s?.value ?? "").trim();
    if (code && String(invite ?? "").trim() !== code) return json({ error: "Invite code is wrong" }, 403);

    const un = String(username ?? "").trim().toLowerCase();
    if (!/^[a-z0-9_.]{3,24}$/.test(un)) return json({ error: "Username: 3–24 letters, numbers, _ or ." }, 400);
    if (String(password ?? "").length < 6) return json({ error: "Password needs at least 6 characters" }, 400);

    const { error } = await admin.auth.admin.createUser({
      email: `${un}@nook-users.app`,
      password,
      email_confirm: true,
      user_metadata: { username: un, display: String(display || un).trim().slice(0, 40) },
    });
    if (error) {
      return json({ error: /already|registered|exists/i.test(error.message) ? "That username is taken" : error.message }, 400);
    }
    return json({ ok: true });
  } catch {
    return json({ error: "Bad request" }, 400);
  }
});
