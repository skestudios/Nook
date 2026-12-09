<div align="center">

<img src="app/www/logo.png" alt="Nook crow logo" width="96" />

# Nook

**A small, private chat app for two people and their friends.**
Messages, snaps, calls, games and a shared to-do, running on your own Supabase project.

[![CI](https://github.com/OWNER/REPO/actions/workflows/ci.yml/badge.svg)](https://github.com/OWNER/REPO/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platform](https://img.shields.io/badge/platform-web%20%7C%20Android-lightgrey)
![Backend](https://img.shields.io/badge/backend-Supabase-3ecf8e)

<img src="docs/screenshots/overview.png" alt="Nook screenshots: chat list, conversation, games, status" width="860" />

</div>

## Download

<div align="center">

<a href="../../releases/latest/download/Nook.apk"><img src="docs/download-apk.png" alt="Download Nook for Android" width="420" /></a>

![Latest version](https://img.shields.io/github/v/release/OWNER/REPO?label=version&color=111111)

</div>

> **How to install:** open this page on your Android phone, tap the button above, then open the downloaded file. If Android asks, allow "Install unknown apps" for your browser. Make an account with a username and password, then message your friend.

## Why Nook?
- **You own the data.** Everything lives in a Supabase project you control. No tracking, no ads.
- **No build step.** The app is plain HTML, CSS and JavaScript with a single vendored library.
- **Secure by default.** Every table has Row Level Security. People only see chats they are part of.
- **Made for pairs.** Features are designed around two people: shared to-do, games, draw together, nudge.

## Features
| | |
|---|---|
| **Chat** | Text, photos, video, voice notes, files and links. Online presence, typing, Instagram-style "Sent / Seen 1m ago". |
| **Message actions** | Emoji reactions, replies, edit, delete for everyone, star, double-tap heart. |
| **Privacy** | View-once snaps, disappearing messages (1 h / 24 h / 7 d) per chat, optional invite code for sign-up. |
| **Status** | Text, photo or video stories that vanish after 24 hours. |
| **Together** | Shared to-do list, tic-tac-toe, rock paper scissors, connect 4, live drawing canvas, nudge, media gallery. |
| **Calls** | Peer-to-peer voice and video (WebRTC) with mute, camera off and flip. TURN relay for mobile data. |
| **Profile** | Photo, display name and about. |

<details>
<summary>More screenshots</summary>

<img src="docs/screenshots/conversation.png" width="260" /> <img src="docs/screenshots/games.png" width="260" /> <img src="docs/screenshots/tools.png" width="260" />
<img src="docs/screenshots/status.png" width="260" /> <img src="docs/screenshots/call.png" width="260" />

</details>

## Quick start
You need a free [Supabase](https://supabase.com) account. Full walkthrough: **[docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)**.

```bash
# 1. Create a Supabase project, then run supabase/schema.sql in the SQL editor
# 2. Deploy the three edge functions in supabase/functions (register, turn, snap-purge)
# 3. Point the app at your project
cp app/www/config.example.js app/www/config.js   # add your URL and anon key
# 4. Run it
npx serve app/www
```

### Build the Android app
Fork the repo, add two repository secrets (`NOOK_SUPABASE_URL`, `NOOK_SUPABASE_ANON_KEY`), then run **Actions → Build Android APK → Run workflow**. Download `Nook-apk` from the run's artifacts. Details in [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md#android-app).

## How it works
```
 Browser / Android (Capacitor)
        │  supabase-js  (anon key + user session)
        ▼
 Supabase ── Auth ── Postgres + RLS ── Realtime ── Storage
        │                │
        │                └─ security-definer functions (edit, delete, mark read, snaps, games)
        └─ Edge Functions: register · turn · snap-purge
 Calls: WebRTC peer-to-peer, signalling through the `signals` table, TURN via Cloudflare
```
Read more in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Repository layout
```
app/www/            the whole app (core.js, chat.js, extras.js, calls.js)
app/assets/         app icon and startup screen sources
supabase/schema.sql database: tables, policies, functions, storage
supabase/functions/ edge functions
docs/               architecture, self-hosting, screenshots
.github/workflows/  CI and Android build
```

## Limitations (honest list)
- Not end-to-end encrypted: the person running the Supabase project can read messages.
- Files use unguessable public URLs, not private signed URLs.
- No push notifications or ringing while the app is closed (needs Firebase).
- No group chats yet.
- Call reliability depends on TURN. Set it up before relying on calls over mobile data.

## Roadmap
- [ ] Push notifications (Firebase)
- [ ] Group chats
- [ ] Signed URLs for private media
- [ ] Optional end-to-end encryption
- [ ] Automated browser tests

## Contributing
Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems privately, see [SECURITY.md](SECURITY.md).

## License
Code is [MIT](LICENSE). The Nook crow logo and name in `app/assets` and `app/www/logo.png` are not covered by the MIT license; replace them if you publish your own fork.
