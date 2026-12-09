# Self-hosting guide

About 15 minutes. Everything runs on free tiers.

## 1. Create the Supabase project
1. Sign in at [supabase.com](https://supabase.com) and create a project. Save the database password.
2. **SQL Editor → New query**, paste all of `supabase/schema.sql`, **Run**. It is meant for a fresh project.
3. **Authentication → Providers → Email**: keep it enabled. Accounts are created already confirmed by the `register` function.
4. **Project Settings → API**: copy the **Project URL** and the **anon public** key. Never use the service-role key in the app.

## 2. Deploy the edge functions
With the [Supabase CLI](https://supabase.com/docs/guides/cli):
```bash
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase functions deploy register
supabase functions deploy turn
supabase functions deploy snap-purge
```
(Or create each function in the dashboard and paste the code from `supabase/functions/*/index.ts`.)

## 3. Configure the app
```bash
cp app/www/config.example.js app/www/config.js
```
Fill in `url` and `key`. `config.js` is git-ignored.

Run locally with `npx serve app/www` and open it in two browser profiles to test.

## 4. Optional: limit sign-ups
```sql
update public.app_settings set value = 'your-secret-code' where key = 'invite_code';
```
New users must then enter the code. Set it back to `''` to allow open sign-up. **Until you set a code, anyone who finds your app can register.**

## 5. Optional: calls between strict networks
Calls are peer-to-peer. Across different networks a TURN relay is needed.
Pick one provider and add its secrets under Supabase → Edge Functions → Secrets:
- **Metered** (free tier, email signup): add `METERED_TURN_USERNAME` and `METERED_TURN_CREDENTIAL` from your Metered dashboard. Optional `METERED_TURN_HOST` (default `standard.relay.metered.ca`).
- **Cloudflare**: create a TURN key under Realtime → TURN, then add `CF_TURN_KEY_ID` and `CF_TURN_API_TOKEN`.

The app asks the `turn` function for credentials at the start of each call and falls back to the shared relay in `config.js`.

## Android app
1. Fork this repository.
2. **Settings → Secrets and variables → Actions → New repository secret**: add `NOOK_SUPABASE_URL` and `NOOK_SUPABASE_ANON_KEY`.
3. **Actions → Build Android APK → Run workflow**. Download `Nook-apk` from the finished run. Tag a release (`v2.0.0`) to attach `Nook.apk` to a GitHub release.
4. Install the APK. If you replace an older install and the icon looks old, uninstall first (Android caches launcher icons).

The build is a **debug** APK. For Play Store publishing you need a signed release build, which is out of scope here.

## Maintenance
- Disappearing messages are hidden when they expire; rows stay until you delete them. Add a scheduled `delete from public.messages where expires_at < now()` if you want them removed.
- Free Supabase projects pause after about a week of inactivity. Restore from the dashboard.
- Back up with `pg_dump` or the dashboard's backup tools.

## Status of the schema
`supabase/schema.sql` was reconstructed from a running project's catalog and its core (tables, constraints, indexes, policies, functions, triggers) was dry-run in a rolled-back scratch schema. The parts that touch Supabase-managed schemas (the `auth.users` trigger, storage policy and realtime publication) could not be dry-run that way, so check them the first time you apply the file. Open an issue if something fails.
