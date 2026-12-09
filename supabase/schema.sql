-- Nook database schema (Postgres / Supabase)
-- Run once in a fresh Supabase project: Dashboard > SQL Editor > paste > Run.
-- Everything is protected by Row Level Security: a signed-in user can only
-- see rows that belong to them or to a chat they take part in.

-- ───────────── Tables ─────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  display text not null,
  about text not null default '',
  avatar text,
  created_at timestamptz not null default now()
);

create table public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  type text not null default 'text' check (type in ('text','image','video','audio','file','game','snap')),
  body text not null default '' check (char_length(body) <= 8000),
  url text,
  name text,
  mime text,
  size bigint,
  reply_to bigint references public.messages(id) on delete set null,
  game_id uuid,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  viewed_at timestamptz,
  edited_at timestamptz,
  deleted_at timestamptz,
  expires_at timestamptz
);
create index messages_sender_idx    on public.messages (sender, recipient, id desc);
create index messages_recipient_idx on public.messages (recipient, sender, id desc);
create index messages_expires_idx   on public.messages (expires_at) where expires_at is not null;

create table public.reactions (
  message_id bigint not null references public.messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) <= 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create table public.starred (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  message_id bigint not null references public.messages(id) on delete cascade,
  primary key (user_id, message_id)
);

create table public.signals (            -- call signalling + nudge/doodle events (auto-cleaned)
  id bigint generated always as identity primary key,
  sender uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('invite','answer','ice','end','busy','nudge','doodle','doodle_no')),
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.statuses (           -- 24-hour stories
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  type text not null check (type in ('text','image','video')),
  body text not null default '' check (char_length(body) <= 500),
  url text,
  bg text not null default '#2F6FED' check (bg ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index statuses_user_idx on public.statuses (user_id, created_at desc);

create table public.tasks (              -- shared to-do list for a pair (a < b)
  id bigint generated always as identity primary key,
  a uuid not null references public.profiles(id) on delete cascade,
  b uuid not null references public.profiles(id) on delete cascade,
  text text not null check (char_length(text) between 1 and 200),
  done boolean not null default false,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  check (a < b)
);
create index tasks_pair_idx on public.tasks (a, b);

create table public.chat_settings (      -- per-pair settings (disappearing messages)
  a uuid not null references public.profiles(id) on delete cascade,
  b uuid not null references public.profiles(id) on delete cascade,
  ttl_seconds integer,
  primary key (a, b),
  check (a < b)
);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('ttt','rps','c4')),
  p1 uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  p2 uuid not null references public.profiles(id) on delete cascade,
  state jsonb not null,
  turn uuid,
  status text not null default 'active' check (status in ('active','done')),
  winner uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index games_pair on public.games (p1, p2);

create table public.app_settings (       -- server-side only (invite code); no client policies
  key text primary key,
  value text not null
);
insert into public.app_settings(key, value) values ('invite_code', '');  -- set a code to require invites

-- ───────────── Functions ─────────────
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null and coalesce(new.raw_user_meta_data->>'username','') <> '' then
    insert into public.profiles(id, username, display) values (
      new.id, new.raw_user_meta_data->>'username',
      coalesce(nullif(new.raw_user_meta_data->>'display',''), new.raw_user_meta_data->>'username'))
    on conflict (id) do nothing;
  end if;
  return new;
end $$;

create function public.touch_game() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

create function public.cleanup_signals() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.signals where created_at < now() - interval '10 minutes';
  return null;
end $$;

create function public.messages_set_expiry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t int;
begin
  new.edited_at := null; new.deleted_at := null; new.expires_at := null;
  select ttl_seconds into t from public.chat_settings
   where a = least(new.sender, new.recipient) and b = greatest(new.sender, new.recipient);
  if t is not null and t > 0 then new.expires_at := now() + make_interval(secs => t); end if;
  return new;
end $$;

create function public.chat_list() returns table(
  peer uuid, username text, display text, avatar text, last_id bigint, last_sender uuid,
  last_type text, last_body text, last_name text, last_deleted boolean, last_at timestamptz, unread bigint)
language sql stable set search_path = '' as $$
  with t as (
    select case when m.sender = (select auth.uid()) then m.recipient else m.sender end as peer_id, m.*
    from public.messages m where m.expires_at is null or m.expires_at > now()),
  l as (select distinct on (peer_id) * from t order by peer_id, id desc)
  select l.peer_id, p.username, p.display, p.avatar, l.id, l.sender, l.type, l.body, l.name,
         (l.deleted_at is not null), l.created_at,
    (select count(*) from public.messages x
       where x.sender = l.peer_id and x.recipient = (select auth.uid()) and x.read_at is null
         and (x.expires_at is null or x.expires_at > now()))
  from l join public.profiles p on p.id = l.peer_id
  order by l.id desc;
$$;

create function public.chat_ttl(peer uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select ttl_seconds from public.chat_settings
  where a = least((select auth.uid()), peer) and b = greatest((select auth.uid()), peer);
$$;

create function public.mark_read(peer uuid) returns void
language sql security definer set search_path = '' as $$
  update public.messages set read_at = now()
  where sender = peer and recipient = (select auth.uid()) and read_at is null;
$$;

create function public.edit_message(mid bigint, new_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if char_length(btrim(coalesce(new_body, ''))) = 0 or char_length(new_body) > 8000 then raise exception 'bad message'; end if;
  update public.messages set body = new_body, edited_at = now()
   where id = mid and sender = (select auth.uid()) and type = 'text' and deleted_at is null;
end $$;

create function public.delete_message(mid bigint) returns void
language sql security definer set search_path = '' as $$
  update public.messages set deleted_at = now(), body = '', url = null, name = null, mime = null, size = null
   where id = mid and sender = (select auth.uid()) and type in ('text','image','video','audio','file');
$$;

create function public.open_snap(msg bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare u text;
begin
  select url into u from public.messages
   where id = msg and type = 'snap' and recipient = (select auth.uid()) and viewed_at is null for update;
  if u is null then return null; end if;
  update public.messages set viewed_at = now(), url = null where id = msg;
  return u;
end $$;

create function public.set_disappearing(peer uuid, secs integer) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null or me = peer then raise exception 'not allowed'; end if;
  if secs is not null and secs not in (0, 3600, 86400, 604800) then raise exception 'bad value'; end if;
  insert into public.chat_settings(a, b, ttl_seconds) values (least(me, peer), greatest(me, peer), nullif(secs, 0))
    on conflict (a, b) do update set ttl_seconds = excluded.ttl_seconds;
end $$;

create function public.rps_pick(gid uuid, choice text) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.games; me uuid := (select auth.uid()); other uuid; picks jsonb; a text; b text; w uuid; sc jsonb; done boolean;
begin
  if choice not in ('r','p','s') then raise exception 'bad choice'; end if;
  select * into g from public.games where id = gid for update;
  if g.id is null or g.kind <> 'rps' or g.status <> 'active' or me is null or me not in (g.p1, g.p2) then raise exception 'not allowed'; end if;
  other := case when me = g.p1 then g.p2 else g.p1 end;
  picks := coalesce(g.state->'picks', '{}'::jsonb);
  if picks ? me::text then return; end if;
  picks := picks || jsonb_build_object(me::text, choice);
  if picks ? other::text then
    a := picks->>(g.p1::text); b := picks->>(g.p2::text);
    w := case when a = b then null
              when (a='r' and b='s') or (a='p' and b='r') or (a='s' and b='p') then g.p1 else g.p2 end;
    sc := coalesce(g.state->'score', '{}'::jsonb);
    if w is not null then
      sc := jsonb_set(sc, array[w::text], to_jsonb(coalesce((sc->>(w::text))::int, 0) + 1), true);
    end if;
    done := w is not null and (sc->>(w::text))::int >= 2;
    update public.games set
      state = jsonb_build_object('picks', '{}'::jsonb, 'score', sc, 'last', jsonb_build_object('picks', picks, 'winner', w)),
      status = case when done then 'done' else 'active' end,
      winner = case when done then w else null end
    where id = gid;
  else
    update public.games set state = jsonb_set(g.state, '{picks}', picks, true) where id = gid;
  end if;
end $$;

-- ───────────── Triggers ─────────────
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
create trigger messages_set_expiry before insert on public.messages
  for each row execute function public.messages_set_expiry();
create trigger signals_cleanup after insert on public.signals
  for each statement execute function public.cleanup_signals();
create trigger games_touch before update on public.games
  for each row execute function public.touch_game();

-- ───────────── Row Level Security ─────────────
alter table public.profiles      enable row level security;
alter table public.messages      enable row level security;
alter table public.reactions     enable row level security;
alter table public.starred       enable row level security;
alter table public.signals       enable row level security;
alter table public.statuses      enable row level security;
alter table public.tasks         enable row level security;
alter table public.chat_settings enable row level security;
alter table public.games         enable row level security;
alter table public.app_settings  enable row level security;   -- no policies: only the service role reads it

create policy "profiles readable"   on public.profiles for select to authenticated using (true);
create policy "update own profile"  on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "read own messages" on public.messages for select to authenticated
  using ((select auth.uid()) = sender or (select auth.uid()) = recipient);
create policy "send as me" on public.messages for insert to authenticated
  with check (sender = (select auth.uid()));
-- edits, deletes, read receipts and snaps change rows only through the functions above.

create policy "reactions: read in my chats" on public.reactions for select to authenticated
  using (exists (select 1 from public.messages m where m.id = reactions.message_id
         and ((select auth.uid()) = m.sender or (select auth.uid()) = m.recipient)));
create policy "reactions: add mine" on public.reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.messages m
         where m.id = reactions.message_id and ((select auth.uid()) = m.sender or (select auth.uid()) = m.recipient)));
create policy "reactions: change mine" on public.reactions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "reactions: remove mine" on public.reactions for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "read own stars" on public.starred for select to authenticated using (user_id = (select auth.uid()));
create policy "add own stars" on public.starred for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.messages m where m.id = starred.message_id));
create policy "remove own stars" on public.starred for delete to authenticated using (user_id = (select auth.uid()));

create policy "read my signals" on public.signals for select to authenticated using (recipient = (select auth.uid()));
create policy "send signal as me" on public.signals for insert to authenticated with check (sender = (select auth.uid()));
create policy "delete my signals" on public.signals for delete to authenticated using (recipient = (select auth.uid()));

create policy "see status of people you chat with" on public.statuses for select to authenticated
  using (expires_at > now() and (user_id = (select auth.uid()) or exists (
    select 1 from public.messages m
     where (m.sender = (select auth.uid()) and m.recipient = statuses.user_id)
        or (m.sender = statuses.user_id and m.recipient = (select auth.uid())))));
create policy "post own status" on public.statuses for insert to authenticated
  with check (user_id = (select auth.uid()) and expires_at <= now() + interval '24 hours 1 minute');
create policy "delete own status" on public.statuses for delete to authenticated using (user_id = (select auth.uid()));

create policy "read pair tasks" on public.tasks for select to authenticated
  using ((select auth.uid()) = a or (select auth.uid()) = b);
create policy "add pair task" on public.tasks for insert to authenticated
  with check (((select auth.uid()) = a or (select auth.uid()) = b) and created_by = (select auth.uid()));
create policy "update pair task" on public.tasks for update to authenticated
  using ((select auth.uid()) = a or (select auth.uid()) = b)
  with check ((select auth.uid()) = a or (select auth.uid()) = b);
create policy "delete pair task" on public.tasks for delete to authenticated
  using ((select auth.uid()) = a or (select auth.uid()) = b);

create policy "read own chat settings" on public.chat_settings for select to authenticated
  using ((select auth.uid()) = a or (select auth.uid()) = b);

create policy "games: players read" on public.games for select to authenticated
  using ((select auth.uid()) = p1 or (select auth.uid()) = p2);
create policy "games: start as p1" on public.games for insert to authenticated
  with check (p1 = (select auth.uid()) and p2 <> p1);
create policy "games: players update" on public.games for update to authenticated
  using ((select auth.uid()) = p1 or (select auth.uid()) = p2)
  with check ((select auth.uid()) = p1 or (select auth.uid()) = p2);

-- ───────────── Least privilege ─────────────
-- The app only talks to the API as a signed-in user, so anonymous visitors get nothing.
revoke all on all tables    in schema public from anon;
revoke all on all functions in schema public from anon, public;
grant execute on function public.chat_list(), public.chat_ttl(uuid), public.mark_read(uuid),
  public.edit_message(bigint, text), public.delete_message(bigint), public.open_snap(bigint),
  public.set_disappearing(uuid, integer), public.rps_pick(uuid, text) to authenticated;

-- ───────────── Realtime ─────────────
alter publication supabase_realtime add table
  public.messages, public.reactions, public.signals, public.tasks, public.games, public.chat_settings;

-- ───────────── Storage ─────────────
-- Public bucket (files get unguessable paths), 50 MB limit, uploads only into your own folder.
insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-files', 'chat-files', true, 52428800)
on conflict (id) do nothing;

create policy "upload into own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
