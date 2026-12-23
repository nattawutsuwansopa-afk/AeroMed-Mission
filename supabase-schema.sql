-- AeroMed Mission / Supabase schema
-- Run once in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text not null unique,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','editor','viewer')) default 'editor',
  status text not null check (status in ('approved','pending','disabled')) default 'approved',
  created_at timestamptz not null default now(),
  primary key (workspace_id,user_id)
);
create index if not exists workspace_members_user_id_idx on public.workspace_members(user_id);

create table if not exists public.workspace_state (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  payload jsonb not null default '{"personnel":[],"assignments":[],"settings":{}}'::jsonb,
  version bigint not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  device_id text
);

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_state enable row level security;

revoke all on table public.profiles, public.workspaces, public.workspace_members, public.workspace_state from anon, authenticated;
grant select, update on table public.profiles to authenticated;
grant select on table public.workspaces to authenticated;
grant select on table public.workspace_members to authenticated;
grant select, update on table public.workspace_state to authenticated;

create or replace function public.is_workspace_member(target uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.workspace_members m where m.workspace_id=target and m.user_id=(select auth.uid()) and m.status='approved'); $$;

create or replace function public.can_edit_workspace(target uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.workspace_members m where m.workspace_id=target and m.user_id=(select auth.uid()) and m.status='approved' and m.role in ('admin','editor')); $$;

revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.can_edit_workspace(uuid) from public;
grant execute on function public.is_workspace_member(uuid), public.can_edit_workspace(uuid) to authenticated;

create policy "profile_select_own" on public.profiles for select to authenticated using ((select auth.uid())=id);
create policy "profile_update_own" on public.profiles for update to authenticated using ((select auth.uid())=id) with check ((select auth.uid())=id);
create policy "workspace_select_member" on public.workspaces for select to authenticated using (public.is_workspace_member(id));
create policy "member_select_workspace" on public.workspace_members for select to authenticated using (user_id=(select auth.uid()) or public.is_workspace_member(workspace_id));
create policy "state_select_member" on public.workspace_state for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "state_update_editor" on public.workspace_state for update to authenticated using (public.can_edit_workspace(workspace_id)) with check (public.can_edit_workspace(workspace_id));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
  insert into public.profiles(id,full_name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name','')) on conflict(id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

create or replace function public.create_workspace(p_name text)
returns table(workspace_id uuid, workspace_name text, join_code text, role text)
language plpgsql security definer set search_path=public
as $$
declare uid uuid; wid uuid; code text; clean_name text;
begin
  uid := (select auth.uid());
  if uid is null then raise exception 'Authentication required'; end if;
  clean_name := nullif(trim(p_name),'');
  if clean_name is null then raise exception 'Workspace name required'; end if;
  loop
    code := upper(substr(encode(gen_random_bytes(6),'hex'),1,8));
    exit when not exists(select 1 from public.workspaces where workspaces.join_code=code);
  end loop;
  insert into public.workspaces(name,join_code,created_by) values(clean_name,code,uid) returning id into wid;
  insert into public.workspace_members(workspace_id,user_id,role,status) values(wid,uid,'admin','approved');
  insert into public.workspace_state(workspace_id,payload,version,updated_by) values(wid,'{"personnel":[],"assignments":[],"settings":{}}'::jsonb,0,uid);
  return query select wid,clean_name,code,'admin'::text;
end; $$;

create or replace function public.join_workspace(p_code text)
returns table(workspace_id uuid, workspace_name text, join_code text, role text)
language plpgsql security definer set search_path=public
as $$
declare uid uuid; ws public.workspaces%rowtype; clean_code text;
begin
  uid := (select auth.uid());
  if uid is null then raise exception 'Authentication required'; end if;
  clean_code := upper(trim(p_code));
  select * into ws from public.workspaces where workspaces.join_code=clean_code;
  if ws.id is null then raise exception 'Workspace code not found'; end if;
  insert into public.workspace_members(workspace_id,user_id,role,status)
  values(ws.id,uid,'editor','approved')
  on conflict(workspace_id,user_id) do update set status='approved';
  return query select ws.id,ws.name,ws.join_code,(select m.role from public.workspace_members m where m.workspace_id=ws.id and m.user_id=uid);
end; $$;

create or replace function public.update_workspace_name(p_workspace_id uuid, p_name text)
returns table(workspace_id uuid, workspace_name text, join_code text)
language plpgsql security definer set search_path=public
as $$
declare uid uuid; clean_name text; code text;
begin
  uid := (select auth.uid());
  if uid is null then raise exception 'Authentication required'; end if;
  if not exists(
    select 1 from public.workspace_members m
    where m.workspace_id=p_workspace_id and m.user_id=uid and m.status='approved' and m.role='admin'
  ) then raise exception 'Admin role required'; end if;
  clean_name := nullif(trim(p_name),'');
  if clean_name is null then raise exception 'Workspace name required'; end if;
  update public.workspaces set name=clean_name where id=p_workspace_id returning workspaces.join_code into code;
  if code is null then raise exception 'Workspace not found'; end if;
  return query select p_workspace_id,clean_name,code;
end; $$;

revoke all on function public.create_workspace(text), public.join_workspace(text), public.update_workspace_name(uuid,text) from public;
grant execute on function public.create_workspace(text), public.join_workspace(text), public.update_workspace_name(uuid,text) to authenticated;

-- Mission documents and captured images (private bucket, separated by workspace id in the first path segment)
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('mission-documents','mission-documents',false,26214400,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=26214400,allowed_mime_types=array['application/pdf','image/jpeg','image/png','image/webp'];

drop policy if exists "mission_docs_select_member" on storage.objects;
drop policy if exists "mission_docs_insert_editor" on storage.objects;
drop policy if exists "mission_docs_update_editor" on storage.objects;
drop policy if exists "mission_docs_delete_editor" on storage.objects;

create policy "mission_docs_select_member" on storage.objects for select to authenticated
using (
  bucket_id='mission-documents' and
  case when split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    then public.is_workspace_member(split_part(name,'/',1)::uuid) else false end
);
create policy "mission_docs_insert_editor" on storage.objects for insert to authenticated
with check (
  bucket_id='mission-documents' and
  case when split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    then public.can_edit_workspace(split_part(name,'/',1)::uuid) else false end
);
create policy "mission_docs_update_editor" on storage.objects for update to authenticated
using (
  bucket_id='mission-documents' and
  case when split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    then public.can_edit_workspace(split_part(name,'/',1)::uuid) else false end
)
with check (
  bucket_id='mission-documents' and
  case when split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    then public.can_edit_workspace(split_part(name,'/',1)::uuid) else false end
);
create policy "mission_docs_delete_editor" on storage.objects for delete to authenticated
using (
  bucket_id='mission-documents' and
  case when split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    then public.can_edit_workspace(split_part(name,'/',1)::uuid) else false end
);
