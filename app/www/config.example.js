// Copy this file to config.js and fill in your own Supabase project.
// Supabase dashboard > Project Settings > API.
// The anon (publishable) key is meant to be public: access is enforced by Row Level Security.
// Never put the service-role (secret) key here.
window.NOOK = {
  url: "https://YOUR-PROJECT-REF.supabase.co",
  key: "YOUR-ANON-PUBLIC-KEY",
  // Calls use these servers. Calls over mobile data need a TURN relay.
  // Best: set the CF_TURN_KEY_ID and CF_TURN_API_TOKEN secrets in Supabase; the app then
  // fetches private Cloudflare TURN credentials automatically (see docs/SELF_HOSTING.md).
  // The shared relay below is a free fallback that may be slow or unavailable.
  ice: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: ["turn:openrelay.metered.ca:80", "turn:openrelay.metered.ca:443", "turns:openrelay.metered.ca:443?transport=tcp"], username: "openrelayproject", credential: "openrelayproject" },
  ],
};
