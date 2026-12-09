# Supabase

- `schema.sql`: tables, constraints, indexes, Row Level Security policies, functions, triggers, realtime publication and the `chat-files` storage bucket. Run once on a fresh project.
- `functions/register`: creates confirmed accounts from username + password and enforces the optional invite code.
- `functions/turn`: returns short-lived Cloudflare TURN credentials. Needs secrets `CF_TURN_KEY_ID` and `CF_TURN_API_TOKEN`.
- `functions/snap-purge`: deletes a snap's file from storage after the recipient opened it.

See [../docs/SELF_HOSTING.md](../docs/SELF_HOSTING.md).
