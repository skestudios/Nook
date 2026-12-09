import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Hands signed-in users TURN relay credentials for calls. Pick ONE provider via secrets:
//   Metered (static account credentials): METERED_TURN_USERNAME, METERED_TURN_CREDENTIAL
//                                         optional METERED_TURN_HOST (default standard.relay.metered.ca)
//   Cloudflare (short-lived credentials): CF_TURN_KEY_ID, CF_TURN_API_TOKEN
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const mUser = Deno.env.get("METERED_TURN_USERNAME");
  const mCred = Deno.env.get("METERED_TURN_CREDENTIAL");
  if (mUser && mCred) {
    const host = Deno.env.get("METERED_TURN_HOST") || "standard.relay.metered.ca";
    return json({
      iceServers: [
        { urls: "stun:stun.relay.metered.ca:80" },
        {
          urls: [
            `turn:${host}:80`,
            `turn:${host}:80?transport=tcp`,
            `turn:${host}:443`,
            `turns:${host}:443?transport=tcp`,
          ],
          username: mUser,
          credential: mCred,
        },
      ],
    });
  }

  const id = Deno.env.get("CF_TURN_KEY_ID");
  const token = Deno.env.get("CF_TURN_API_TOKEN");
  if (!id || !token) return json({ error: "TURN is not configured yet" }, 503);
  try {
    const r = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ttl: 86400 }),
      },
    );
    if (!r.ok) return json({ error: "Cloudflare refused the request", status: r.status }, 502);
    const d = await r.json();
    const list = Array.isArray(d.iceServers) ? d.iceServers : d.iceServers ? [d.iceServers] : [];
    return json({ iceServers: list });
  } catch (_e) {
    return json({ error: "Could not reach Cloudflare" }, 502);
  }
});
