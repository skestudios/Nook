# Contributing

Thanks for helping! Nook is intentionally small: plain HTML/CSS/JS, no build step for the web app.

## Run it locally
1. Create a Supabase project and run `supabase/schema.sql` (see [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)).
2. `cp app/www/config.example.js app/www/config.js` and fill in your URL and anon key.
3. Serve the folder: `npx serve app/www` (or `python3 -m http.server -d app/www 8080`).
4. Open it in two browser profiles, create two accounts and chat between them.

## Guidelines
- Keep dependencies at zero for the web app. The only vendored library is `supabase-js`.
- Build DOM with the `h()` helper so user text is inserted as text, never as HTML.
- Every new table needs Row Level Security and policies in `supabase/schema.sql`. Prefer a `security definer` function with `set search_path = ''` over opening an `update` policy.
- Never commit `config.js`, keys or personal project URLs. CI checks for this.
- Match the existing style: 2-space indent, small functions, short comments that explain *why*.

## Pull requests
Open an issue first for anything big. Keep PRs focused, fill in the template, and add screenshots for UI changes. CI must pass.
