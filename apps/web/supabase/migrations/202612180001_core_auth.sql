create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null default '',
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()->>'aal') = 'aal2', false)
     and exists(select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin = true)
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, email, display_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data->>'name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  first_name text not null default '', last_name text not null default '', patronymic text,
  country text, city text, preferred_language text not null default 'ru' check (preferred_language in ('ru','en','ro')),
  source text, referral text, status text not null default 'prospect' check (status in ('prospect','active','archived')),
  inquiry_description text, internal_notes text,
  first_contact_at timestamptz, last_contact_at timestamptz, next_follow_up_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create index clients_owner_created_idx on public.clients(owner_id, created_at desc);
create index clients_owner_name_idx on public.clients(owner_id, last_name, first_name);

create table public.client_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null references public.clients(id) on delete cascade,
  kind text not null check (kind in ('phone','email','whatsapp','telegram','viber','facebook','other')),
  value text not null check (length(trim(value)) between 1 and 500),
  normalized_value text not null, label text, is_primary boolean not null default false,
  created_at timestamptz not null default now(), unique(client_id, kind, normalized_value)
);
create index client_contacts_owner_client_idx on public.client_contacts(owner_id, client_id);

create table public.leads (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid references public.clients(id) on delete set null,
  source text, inquiry text not null default '', status text not null default 'new_inquiry' check (status in ('new_inquiry','contacted','consultation','preliminary_research','waiting_customer_info','waiting_poa','quotation_preparation','quotation_sent','waiting_confirmation','converted','on_hold','rejected','closed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), closed_at timestamptz
);
create index leads_owner_status_idx on public.leads(owner_id, status, created_at desc);

create table public.lead_status_history (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete restrict,
  lead_id uuid not null references public.leads(id) on delete cascade,
  old_status text, new_status text not null, changed_by uuid not null references public.profiles(id), reason text,
  changed_at timestamptz not null default now()
);
create index lead_history_owner_idx on public.lead_status_history(owner_id, lead_id, changed_at desc);

create table public.activities (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete restrict,
  entity_type text not null check (entity_type in ('client','lead','order','task','payment','expense')),
  entity_id uuid not null, event_type text not null, summary text not null default '', metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activities_owner_time_idx on public.activities(owner_id, created_at desc);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete restrict,
  actor_id uuid not null references public.profiles(id) on delete restrict, action text not null,
  target_type text not null, target_id uuid, request_id text, metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_owner_time_idx on public.audit_events(owner_id, created_at desc);

create or replace function public.prevent_audit_mutation()
returns trigger language plpgsql as $$ begin raise exception 'audit_events are append-only'; end $$;
create trigger audit_events_immutable before update or delete on public.audit_events for each row execute function public.prevent_audit_mutation();

alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.client_contacts enable row level security;
alter table public.leads enable row level security;
alter table public.lead_status_history enable row level security;
alter table public.activities enable row level security;
alter table public.audit_events enable row level security;

revoke all on public.profiles, public.clients, public.client_contacts, public.leads, public.lead_status_history, public.activities, public.audit_events from anon, authenticated;
grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.clients, public.client_contacts, public.leads, public.activities to authenticated;
grant select, insert on public.lead_status_history, public.audit_events to authenticated;

create policy profiles_read_self on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy clients_admin_all on public.clients for all to authenticated using (public.is_admin() and owner_id = (select auth.uid())) with check (public.is_admin() and owner_id = (select auth.uid()));
create policy contacts_admin_all on public.client_contacts for all to authenticated using (public.is_admin() and owner_id = (select auth.uid()) and exists(select 1 from public.clients c where c.id = client_id and c.owner_id = (select auth.uid()))) with check (public.is_admin() and owner_id = (select auth.uid()) and exists(select 1 from public.clients c where c.id = client_id and c.owner_id = (select auth.uid())));
create policy leads_admin_all on public.leads for all to authenticated using (public.is_admin() and owner_id = (select auth.uid())) with check (public.is_admin() and owner_id = (select auth.uid()));
create policy lead_history_admin_read on public.lead_status_history for select to authenticated using (public.is_admin() and owner_id = (select auth.uid()));
create policy lead_history_admin_insert on public.lead_status_history for insert to authenticated with check (public.is_admin() and owner_id = (select auth.uid()) and changed_by = (select auth.uid()));
create policy activities_admin_all on public.activities for all to authenticated using (public.is_admin() and owner_id = (select auth.uid())) with check (public.is_admin() and owner_id = (select auth.uid()));
create policy audit_admin_read on public.audit_events for select to authenticated using (public.is_admin() and owner_id = (select auth.uid()));
create policy audit_admin_insert on public.audit_events for insert to authenticated with check (public.is_admin() and owner_id = (select auth.uid()) and actor_id = (select auth.uid()));
