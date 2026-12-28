-- ============================================================================
-- Privado - Closed Invite-Only Messaging PWA
-- Migration 001: Core tables, indexes, Row Level Security (RLS), and Realtime
-- ============================================================================

-- Non-exposed schema for internal SECURITY DEFINER RLS helpers
create schema if not exists private;

-- 1. Perfiles de usuario (vinculados a auth.users)
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  username text unique not null,
  display_name text not null,
  role text not null default 'user' check (role in ('owner', 'user')),
  avatar_url text,
  created_at timestamptz default now()
);

-- 2. Códigos de invitación de un solo uso
create table if not exists public.invite_codes (
  code text primary key,
  created_by uuid references public.profiles(id) not null,
  used_by uuid references public.profiles(id),
  is_used boolean not null default false,
  created_at timestamptz default now(),
  used_at timestamptz
);

-- 3. Conversaciones (1 a 1 o grupos)
create table if not exists public.conversations (
  id uuid default gen_random_uuid() primary key,
  is_group boolean not null default false,
  name text,
  created_by uuid references public.profiles(id),
  created_at timestamptz default now()
);

-- 4. Miembros de cada conversación
create table if not exists public.conversation_members (
  conversation_id uuid references public.conversations(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  joined_at timestamptz default now(),
  primary key (conversation_id, user_id)
);

-- 5. Mensajes
create table if not exists public.messages (
  id uuid default gen_random_uuid() primary key,
  conversation_id uuid references public.conversations(id) on delete cascade not null,
  sender_id uuid references public.profiles(id) on delete cascade not null,
  content text not null,
  created_at timestamptz default now()
);

-- 6. Suscripciones para Web Push Notifications
create table if not exists public.push_subscriptions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz default now()
);

-- ============================================================================
-- Indexes (including all foreign keys & hot query paths)
-- ============================================================================

create unique index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));

create index if not exists invite_codes_created_by_idx
  on public.invite_codes (created_by, created_at desc);

create index if not exists invite_codes_used_by_idx
  on public.invite_codes (used_by)
  where used_by is not null;

create index if not exists conversations_created_by_idx
  on public.conversations (created_by)
  where created_by is not null;

create index if not exists conversation_members_user_id_idx
  on public.conversation_members (user_id, conversation_id);

create index if not exists messages_conversation_created_at_idx
  on public.messages (conversation_id, created_at desc);

create index if not exists messages_sender_id_idx
  on public.messages (sender_id);

create index if not exists push_subscriptions_user_id_idx
  on public.push_subscriptions (user_id);

-- ============================================================================
-- Private SECURITY DEFINER Helpers (non-exposed schema, no RLS recursion)
-- ============================================================================

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'owner'
  );
$$;

create or replace function private.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.profiles
  where id = auth.uid();
$$;

create or replace function private.is_conversation_member(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.conversation_members
    where conversation_id = p_conversation_id
      and user_id = auth.uid()
  );
$$;

create or replace function private.can_add_conversation_member(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.conversations c
    where c.id = p_conversation_id
      and (
        c.created_by = auth.uid()
        or (c.is_group = true and private.is_conversation_member(p_conversation_id))
      )
  );
$$;

revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

revoke all on function private.is_owner() from public;
revoke all on function private.current_user_role() from public;
revoke all on function private.is_conversation_member(uuid) from public;
revoke all on function private.can_add_conversation_member(uuid) from public;

grant execute on function private.is_owner() to authenticated, service_role;
grant execute on function private.current_user_role() to authenticated, service_role;
grant execute on function private.is_conversation_member(uuid) to authenticated, service_role;
grant execute on function private.can_add_conversation_member(uuid) to authenticated, service_role;

-- ============================================================================
-- Enable Row Level Security (RLS) on ALL tables
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.invite_codes enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.push_subscriptions enable row level security;

-- ============================================================================
-- RLS Policies: public.profiles
-- ============================================================================

drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Authenticated users can view profiles"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "Users can update own profile without changing role" on public.profiles;
create policy "Users can update own profile without changing role"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and role = (select private.current_user_role())
  );

-- Note: INSERT and DELETE on profiles are intentionally omitted for anon/authenticated.
-- Account creation happens strictly server-side using SUPABASE_SERVICE_ROLE_KEY.

-- ============================================================================
-- RLS Policies: public.invite_codes
-- ============================================================================

drop policy if exists "Owner can view invite codes" on public.invite_codes;
create policy "Owner can view invite codes"
  on public.invite_codes
  for select
  to authenticated
  using ((select private.is_owner()));

drop policy if exists "Owner can create unused invite codes" on public.invite_codes;
create policy "Owner can create unused invite codes"
  on public.invite_codes
  for insert
  to authenticated
  with check (
    (select private.is_owner())
    and created_by = (select auth.uid())
    and is_used = false
    and used_by is null
    and used_at is null
  );

drop policy if exists "Owner can delete unused invite codes" on public.invite_codes;
create policy "Owner can delete unused invite codes"
  on public.invite_codes
  for delete
  to authenticated
  using ((select private.is_owner()) and is_used = false);

-- Note: UPDATE on invite_codes is intentionally omitted for anon/authenticated.
-- Atomic invite consumption happens strictly server-side using SUPABASE_SERVICE_ROLE_KEY.

-- ============================================================================
-- RLS Policies: public.conversations
-- ============================================================================

drop policy if exists "Members can view their conversations" on public.conversations;
create policy "Members can view their conversations"
  on public.conversations
  for select
  to authenticated
  using (
    private.is_conversation_member(id)
    or created_by = (select auth.uid())
  );

drop policy if exists "Authenticated users can create conversations" on public.conversations;
create policy "Authenticated users can create conversations"
  on public.conversations
  for insert
  to authenticated
  with check (created_by = (select auth.uid()));

drop policy if exists "Creators or owner can update conversations" on public.conversations;
create policy "Creators or owner can update conversations"
  on public.conversations
  for update
  to authenticated
  using (
    private.is_conversation_member(id)
    and (created_by = (select auth.uid()) or (select private.is_owner()))
  )
  with check (
    private.is_conversation_member(id)
    and (created_by = (select auth.uid()) or (select private.is_owner()))
  );

drop policy if exists "Creators or owner can delete conversations" on public.conversations;
create policy "Creators or owner can delete conversations"
  on public.conversations
  for delete
  to authenticated
  using (created_by = (select auth.uid()) or (select private.is_owner()));

-- ============================================================================
-- RLS Policies: public.conversation_members
-- ============================================================================

drop policy if exists "Members can view members of their conversations" on public.conversation_members;
create policy "Members can view members of their conversations"
  on public.conversation_members
  for select
  to authenticated
  using (private.is_conversation_member(conversation_id));

drop policy if exists "Creators or group members can add conversation members" on public.conversation_members;
create policy "Creators or group members can add conversation members"
  on public.conversation_members
  for insert
  to authenticated
  with check (private.can_add_conversation_member(conversation_id));

drop policy if exists "Users can leave or creators can remove members" on public.conversation_members;
create policy "Users can leave or creators can remove members"
  on public.conversation_members
  for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.conversations c
      where c.id = conversation_id
        and c.created_by = (select auth.uid())
    )
  );

-- ============================================================================
-- RLS Policies: public.messages
-- ============================================================================

drop policy if exists "Members can read conversation messages" on public.messages;
create policy "Members can read conversation messages"
  on public.messages
  for select
  to authenticated
  using (private.is_conversation_member(conversation_id));

drop policy if exists "Members can send messages to their conversations" on public.messages;
create policy "Members can send messages to their conversations"
  on public.messages
  for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and private.is_conversation_member(conversation_id)
    and length(btrim(content)) > 0
  );

drop policy if exists "Senders can delete their own messages" on public.messages;
create policy "Senders can delete their own messages"
  on public.messages
  for delete
  to authenticated
  using (sender_id = (select auth.uid()));

-- ============================================================================
-- RLS Policies: public.push_subscriptions
-- ============================================================================

drop policy if exists "Users can view own push subscriptions" on public.push_subscriptions;
create policy "Users can view own push subscriptions"
  on public.push_subscriptions
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can insert own push subscriptions" on public.push_subscriptions;
create policy "Users can insert own push subscriptions"
  on public.push_subscriptions
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can update own push subscriptions" on public.push_subscriptions;
create policy "Users can update own push subscriptions"
  on public.push_subscriptions
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can delete own push subscriptions" on public.push_subscriptions;
create policy "Users can delete own push subscriptions"
  on public.push_subscriptions
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ============================================================================
-- Enable Supabase Realtime on public.messages
-- ============================================================================

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- ============================================================================
-- Post-migration checklist (ejecutar manualmente en Supabase Dashboard):
-- 1. Authentication -> Sign In / Providers -> User Signups:
--    Desactivar "Allow new users to sign up" para reforzar la Regla de Seguridad #1.
-- 2. Authentication -> Users -> Add user -> Create new user (con Auto Confirm User)
--    para crear la cuenta del Owner.
-- 3. Ejecutar este INSERT reemplazando el UUID, username y display_name del Owner:
--
-- insert into public.profiles (id, username, display_name, role)
-- values (
--   '<OWNER_AUTH_USER_UUID>',
--   'admin',
--   'Administrador',
--   'owner'
-- );
-- ============================================================================
