# Architecture

Nook is a static web app talking directly to Supabase. There is no custom server.

## Client
Plain JavaScript loaded in order from `index.html`:

| File | Role |
|---|---|
| `core.js` | helpers (`h()` DOM builder, icons, avatars, toasts, sheets), auth, boot, realtime connection |
| `chat.js` | chat list, thread, bubbles, reactions, replies, edit/delete, snaps, composer, voice notes |
| `extras.js` | status, profile, shared to-do, starred, gallery, games, nudge, draw together |
| `calls.js` | WebRTC calls and signalling |
| `start.js` | removes the startup splash once the app has booted |

Safety rules in the client: text is inserted as text (never `innerHTML`), and media URLs are only accepted when they point to your own Supabase storage (`safeUrl()`).

## Data model
`profiles`, `messages`, `reactions`, `starred`, `signals`, `statuses`, `tasks`, `chat_settings`, `games`, `app_settings`. See `supabase/schema.sql`.

Usernames map to a synthetic e-mail `username@nook-users.app` so people sign in with a username and password. The `register` edge function creates confirmed accounts and checks the optional invite code.

## Security model
- Row Level Security is on for every table. Policies limit rows to the sender/recipient (or the pair, or the owner).
- Messages cannot be updated directly by clients. Edit, delete, mark-read, open-snap and game moves go through `security definer` functions that check `auth.uid()` and use `set search_path = ''`.
- Anonymous visitors have no table or function access (see "Least privilege" in the schema).
- `app_settings` has no policies: only the service role (edge functions) can read the invite code.
- Storage: uploads are allowed only into a folder named after your user id. The bucket is public with unguessable paths. Snap files are deleted by `snap-purge` after they are opened.

## Realtime
- `postgres_changes` on messages, reactions, signals, tasks, games and chat_settings.
- A presence channel for online status; broadcast for typing.

## Calls
1. Caller inserts an `invite` row into `signals`; the callee receives it over realtime.
2. Answer and ICE candidates travel the same way. Signals are deleted after 10 minutes by a trigger.
3. Media flows peer-to-peer. For different networks a TURN relay is required: the `turn` edge function returns short-lived Cloudflare credentials to signed-in users.

## Android
Capacitor wraps `app/www`. GitHub Actions generates the Android project, creates icons and startup screen from `app/assets` with `app/scripts/apply_branding.py`, adds camera and microphone permissions and builds a debug APK.
