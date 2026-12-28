-- ============================================================================
-- Privado - Migration 002: Performance RPC, WebAuthn Passkeys (Face ID 2FA),
-- and End-to-End Encryption (E2EE) key storage
-- ============================================================================

-- 1. Extend profiles with Face ID 2FA flag & E2EE public key + encrypted backup
alter table public.profiles
  add column if not exists mfa_faceid_enabled boolean not null default false,
  add column if not exists e2ee_public_key text,
  add column if not exists e2ee_encrypted_backup jsonb;

-- 2. WebAuthn Passkeys (Face ID / Touch ID 2FA credentials)
create table if not exists public.user_passkeys (
  id text primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  public_key text not null,
  counter bigint not null default 0,
  device_name text not null,
  transports text[],
  backed_up boolean not null default false,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists user_passkeys_user_id_idx
  on public.user_passkeys (user_id);

alter table public.user_passkeys enable row level security;

drop policy if exists "Users can view own passkeys" on public.user_passkeys;
create policy "Users can view own passkeys"
  on public.user_passkeys
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can delete own passkeys" on public.user_passkeys;
create policy "Users can delete own passkeys"
  on public.user_passkeys
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- 3. Short-lived WebAuthn challenges (server-side service_role only)
create table if not exists public.webauthn_challenges (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  challenge text not null,
  type text not null check (type in ('registration', 'authentication')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists webauthn_challenges_user_type_idx
  on public.webauthn_challenges (user_id, type, expires_at desc);

alter table public.webauthn_challenges enable row level security;
-- Intentionally NO anon/authenticated policies: managed strictly via service_role.

-- 4. Per-conversation wrapped AES-GCM keys for E2EE (supports 1-to-1 & groups)
create table if not exists public.conversation_keys (
  conversation_id uuid references public.conversations(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  encrypted_key text not null,
  sender_public_key text not null,
  iv text not null,
  key_version int not null default 1,
  created_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists conversation_keys_user_id_idx
  on public.conversation_keys (user_id);

alter table public.conversation_keys enable row level security;

drop policy if exists "Users can view own conversation keys" on public.conversation_keys;
create policy "Users can view own conversation keys"
  on public.conversation_keys
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Conversation members can insert conversation keys" on public.conversation_keys;
create policy "Conversation members can insert conversation keys"
  on public.conversation_keys
  for insert
  to authenticated
  with check (private.is_conversation_member(conversation_id));

drop policy if exists "Users can update own conversation keys" on public.conversation_keys;
create policy "Users can update own conversation keys"
  on public.conversation_keys
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 5. Single-round-trip RPC for /chat conversation list (SECURITY INVOKER -> enforces RLS)
create or replace function public.get_user_conversations()
returns table (
  id uuid,
  is_group boolean,
  name text,
  created_at timestamptz,
  members jsonb,
  last_message jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.id,
    c.is_group,
    c.name,
    c.created_at,
    coalesce(mem.members, '[]'::jsonb) as members,
    lm.last_message
  from public.conversation_members my_cm
  join public.conversations c
    on c.id = my_cm.conversation_id
  left join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'username', p.username,
        'display_name', p.display_name,
        'avatar_url', p.avatar_url,
        'e2ee_public_key', p.e2ee_public_key
      )
      order by p.display_name asc
    ) as members
    from public.conversation_members cm
    join public.profiles p on p.id = cm.user_id
    where cm.conversation_id = c.id
  ) mem on true
  left join lateral (
    select jsonb_build_object(
      'id', m.id,
      'conversation_id', m.conversation_id,
      'sender_id', m.sender_id,
      'content', m.content,
      'created_at', m.created_at
    ) as last_message
    from public.messages m
    where m.conversation_id = c.id
    order by m.created_at desc
    limit 1
  ) lm on true
  where my_cm.user_id = (select auth.uid())
  order by coalesce((lm.last_message->>'created_at')::timestamptz, c.created_at) desc;
$$;

revoke all on function public.get_user_conversations() from public;
grant execute on function public.get_user_conversations() to authenticated;
