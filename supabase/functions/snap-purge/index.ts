import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// After the recipient has opened a snap, delete the file from storage.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { id } = await req.json();
    const url = Deno.env.get("SUPABASE_URL")!;
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: me } = await asUser.auth.getUser();
    if (!me?.user) return json({ error: "Not signed in" }, 401);
    // RLS limits this to messages in my own chats
    const { data: m } = await asUser.from("messages").select("id,type,recipient,name,viewed_at").eq("id", id).maybeSingle();
    if (!m || m.type !== "snap" || m.recipient !== me.user.id || !m.viewed_at || !m.name) return json({ ok: false });
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    await admin.storage.from("chat-files").remove([m.name]);
    await admin.from("messages").update({ name: null }).eq("id", id);
    return json({ ok: true });
  } catch (_e) {
    return json({ ok: false }, 400);
  }
});
