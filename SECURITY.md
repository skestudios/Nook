# Security policy

## Reporting a vulnerability
Please do **not** open a public issue. Use GitHub's private reporting: **Security tab → Report a vulnerability**. Include what you found, how to reproduce it, and the impact. We aim to reply within a week.

## Supported versions
Only the latest release on `main` receives fixes.

## Scope notes
- The Supabase **anon key** in `config.js` is public by design. Access is enforced by Row Level Security in `supabase/schema.sql`. Reports that only say "the anon key is visible" are not vulnerabilities.
- The **service_role key** must never appear in the app or the repository. It is used only inside Edge Functions.
- Files in the `chat-files` bucket are served from unguessable public URLs. They are not private. This is a documented trade-off (see `docs/ARCHITECTURE.md`).
- Messages are protected in transit and at rest by Supabase, but are **not end-to-end encrypted**. The operator of the Supabase project can read them.
