-- ArchiveFlow core schema and security boundary.
-- Apply through the Supabase migration runner, which wraps each migration in a
-- transaction. Do not execute as raw SQL outside that runner. This migration is
-- intentionally not idempotent: stop and inspect if any objects already exist.

-- Data API exposure is opt-in. Explicit grants below remain necessary even when
-- automatic table grants are disabled in the Supabase project settings.
grant usage on schema public to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text not null default '',
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_email_lower_unique on public.profiles (lower(email)) where email is not null;

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  first_name text not null default '', last_name text not null default '', patronymic text,
  country text, city text, preferred_language text not null default 'ru' check (preferred_language in ('ru','en','ro')),
  source text, referral text,
  status text not null default 'prospect' check (status in ('prospect','active','archived')),
  inquiry_description text, internal_notes text,
  first_contact_at timestamptz, last_contact_at timestamptz, next_follow_up_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz,
  unique (id, owner_id),
  check ((status = 'archived') = (archived_at is not null))
);
create index clients_owner_created_idx on public.clients(owner_id, created_at desc);
create index clients_owner_name_idx on public.clients(owner_id, last_name, first_name);
create index clients_owner_status_idx on public.clients(owner_id, status, created_at desc);

create table public.client_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  kind text not null check (kind in ('phone','email','whatsapp','telegram','viber','facebook','other')),
  value text not null check (length(trim(value)) between 1 and 500),
  normalized_value text not null, label text, is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict,
  unique(client_id, kind, normalized_value)
);
create index client_contacts_owner_client_idx on public.client_contacts(owner_id, client_id);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid,
  source text, inquiry text not null default '',
  status text not null default 'new_inquiry' check (status in ('new_inquiry','contacted','consultation','preliminary_research','waiting_customer_info','waiting_poa','quotation_preparation','quotation_sent','waiting_confirmation','converted','on_hold','rejected','closed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), closed_at timestamptz,
  unique (id, owner_id),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict
);
create index leads_owner_status_idx on public.leads(owner_id, status, created_at desc);
create index leads_owner_client_idx on public.leads(owner_id, client_id) where client_id is not null;

create table public.lead_status_history (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  lead_id uuid not null,
  old_status text, new_status text not null,
  changed_by uuid references public.profiles(id) on delete restrict,
  reason text,
  changed_at timestamptz not null default now(),
  foreign key (lead_id, owner_id) references public.leads(id, owner_id) on delete restrict,
  check (changed_by is null or changed_by = owner_id)
);
create index lead_history_owner_idx on public.lead_status_history(owner_id, lead_id, changed_at desc);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  entity_type text not null check (entity_type in ('client','lead','order','task','payment','expense')),
  entity_id uuid not null, event_type text not null, summary text not null default '', metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activities_owner_time_idx on public.activities(owner_id, created_at desc);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  actor_id uuid references public.profiles(id) on delete restrict,
  action text not null,
  target_type text not null,
  target_id uuid,
  request_id uuid,
  metadata jsonb not null default '{}'::jsonb check (pg_column_size(metadata) <= 4096),
  created_at timestamptz not null default now(),
  check (actor_id is null or actor_id = owner_id)
);
create index audit_owner_time_idx on public.audit_events(owner_id, created_at desc);
create index audit_target_idx on public.audit_events(owner_id, target_type, target_id, created_at desc);

-- Profile provisioning trusts only auth.users columns. User metadata cannot set
-- roles. Existing Auth users are backfilled without changing any existing role.
create function public.handle_auth_user_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles as current_profile(id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'name', ''))
  on conflict (id) do update
    set email = excluded.email,
        display_name = case when current_profile.display_name = '' then excluded.display_name else current_profile.display_name end;
  return new;
end;
$$;
alter function public.handle_auth_user_profile() owner to postgres;
revoke all on function public.handle_auth_user_profile() from public, anon, authenticated;
create trigger on_auth_user_profile_sync
  after insert or update of email on auth.users
  for each row execute function public.handle_auth_user_profile();
insert into public.profiles as current_profile(id, email, display_name)
select u.id, u.email, coalesce(u.raw_user_meta_data->>'name', '')
from auth.users u
on conflict (id) do update
  set email = excluded.email,
      display_name = case when current_profile.display_name = '' then excluded.display_name else current_profile.display_name end;

-- Prevent self-promotion through any future accidental profile UPDATE grant.
create function public.guard_profile_admin_flag()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.is_admin is distinct from old.is_admin and current_user <> 'postgres' then
    raise exception 'administrator role changes require the database owner';
  end if;
  return new;
end;
$$;
alter function public.guard_profile_admin_flag() owner to postgres;
revoke all on function public.guard_profile_admin_flag() from public, anon, authenticated;
create trigger profiles_admin_flag_guard before update of is_admin on public.profiles
  for each row execute function public.guard_profile_admin_flag();

create function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()->>'aal') = 'aal2', false)
     and exists(select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin = true)
$$;
alter function public.is_admin() owner to postgres;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
alter function public.touch_updated_at() owner to postgres;
revoke all on function public.touch_updated_at() from public, anon, authenticated;
create trigger profiles_touch_updated_at before update on public.profiles for each row execute function public.touch_updated_at();
create trigger clients_touch_updated_at before update on public.clients for each row execute function public.touch_updated_at();
create trigger contacts_touch_updated_at before update on public.client_contacts for each row execute function public.touch_updated_at();
create trigger leads_touch_updated_at before update on public.leads for each row execute function public.touch_updated_at();

create function public.reject_client_delete()
returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'clients must be archived, not deleted'; end;
$$;
alter function public.reject_client_delete() owner to postgres;
revoke all on function public.reject_client_delete() from public, anon, authenticated;
create trigger clients_archive_instead_of_delete before delete on public.clients
  for each row execute function public.reject_client_delete();

-- Client references in the current activity table are checked even though its
-- polymorphic shape anticipates future entity tables.
create function public.check_activity_entity_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.entity_type = 'client' and not exists (
    select 1 from public.clients c where c.id = new.entity_id and c.owner_id = new.owner_id
  ) then raise exception 'activity client reference must belong to its owner';
  elsif new.entity_type = 'lead' and not exists (
    select 1 from public.leads l where l.id = new.entity_id and l.owner_id = new.owner_id
  ) then raise exception 'activity lead reference must belong to its owner';
  end if;
  return new;
end;
$$;
alter function public.check_activity_entity_owner() owner to postgres;
revoke all on function public.check_activity_entity_owner() from public, anon, authenticated;
create trigger activities_entity_owner before insert or update of owner_id, entity_type, entity_id on public.activities
  for each row execute function public.check_activity_entity_owner();

-- Lead status history is database-generated and records transitions only.
create function public.record_lead_status_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return new; end if;
  insert into public.lead_status_history(owner_id, lead_id, old_status, new_status, changed_by)
  values (new.owner_id, new.id, case when tg_op = 'INSERT' then null else old.status end,
          new.status, (select auth.uid()));
  return new;
end;
$$;
alter function public.record_lead_status_change() owner to postgres;
revoke all on function public.record_lead_status_change() from public, anon, authenticated;
create trigger leads_record_status after insert or update of status on public.leads
  for each row execute function public.record_lead_status_change();

-- Audit trigger stores identifiers and controlled status values only. It never
-- copies names, contact values, inquiry text, notes, or arbitrary row JSON.
create function public.capture_business_audit_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_target uuid;
  v_action text;
  v_type text := tg_table_name;
  v_metadata jsonb := '{}'::jsonb;
  v_actor uuid := (select auth.uid());
begin
  if tg_op = 'DELETE' then v_owner := old.owner_id; v_target := old.id; v_action := lower(tg_op);
  else v_owner := new.owner_id; v_target := new.id; v_action := lower(tg_op);
  end if;
  if tg_table_name = 'clients' then
    if tg_op = 'UPDATE' and old.status is distinct from new.status then
      v_metadata := jsonb_build_object('old_status', old.status, 'new_status', new.status);
    elsif tg_op = 'INSERT' then v_metadata := jsonb_build_object('status', new.status);
    end if;
  elsif tg_table_name = 'leads' then
    if tg_op = 'UPDATE' and old.status is distinct from new.status then
      v_metadata := jsonb_build_object('old_status', old.status, 'new_status', new.status);
    elsif tg_op = 'INSERT' then v_metadata := jsonb_build_object('status', new.status);
    end if;
  else
    if tg_op = 'DELETE' then v_metadata := jsonb_build_object('kind', old.kind);
    else v_metadata := jsonb_build_object('kind', new.kind);
    end if;
  end if;
  insert into public.audit_events(owner_id, actor_id, action, target_type, target_id, metadata)
  values (v_owner, case when v_actor = v_owner then v_actor else null end, v_action, v_type, v_target, v_metadata);
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;
alter function public.capture_business_audit_event() owner to postgres;
revoke all on function public.capture_business_audit_event() from public, anon, authenticated;
create trigger clients_audit after insert or update or delete on public.clients for each row execute function public.capture_business_audit_event();
create trigger contacts_audit after insert or update or delete on public.client_contacts for each row execute function public.capture_business_audit_event();
create trigger leads_audit after insert or update or delete on public.leads for each row execute function public.capture_business_audit_event();

create function public.capture_admin_role_audit_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.is_admin is distinct from old.is_admin then
    insert into public.audit_events(owner_id, actor_id, action, target_type, target_id, metadata)
    values (new.id, null, 'administrator_role_changed', 'profile', new.id,
            jsonb_build_object('old_is_admin', old.is_admin, 'new_is_admin', new.is_admin));
  end if;
  return new;
end;
$$;
alter function public.capture_admin_role_audit_event() owner to postgres;
revoke all on function public.capture_admin_role_audit_event() from public, anon, authenticated;
create trigger profiles_admin_role_audit after update of is_admin on public.profiles
  for each row execute function public.capture_admin_role_audit_event();

create function public.reject_audit_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'audit_events are append-only'; end;
$$;
alter function public.reject_audit_mutation() owner to postgres;
revoke all on function public.reject_audit_mutation() from public, anon, authenticated;
create trigger audit_events_immutable before update or delete on public.audit_events
  for each row execute function public.reject_audit_mutation();
create trigger audit_events_no_truncate before truncate on public.audit_events
  for each statement execute function public.reject_audit_mutation();

-- Business-table RLS is deny-by-default and requires both administrator status
-- and AAL2. The restrictive policies ensure a future permissive policy cannot
-- weaken the MFA boundary.
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.client_contacts enable row level security;
alter table public.leads enable row level security;
alter table public.lead_status_history enable row level security;
alter table public.activities enable row level security;
alter table public.audit_events enable row level security;

revoke all on public.profiles, public.clients, public.client_contacts, public.leads,
  public.lead_status_history, public.activities, public.audit_events from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update on public.clients, public.client_contacts, public.leads to authenticated;
grant select, insert on public.activities to authenticated;
grant select on public.lead_status_history, public.audit_events to authenticated;

create policy profiles_read_self on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy clients_admin_read on public.clients for select to authenticated using (public.is_admin() and owner_id = (select auth.uid()));
create policy clients_admin_insert on public.clients for insert to authenticated with check (public.is_admin() and owner_id = (select auth.uid()));
create policy clients_admin_update on public.clients for update to authenticated using (public.is_admin() and owner_id = (select auth.uid())) with check (public.is_admin() and owner_id = (select auth.uid()));
create policy contacts_admin_read on public.client_contacts for select to authenticated using (public.is_admin() and owner_id = (select auth.uid()));
create policy contacts_admin_insert on public.client_contacts for insert to authenticated with check (public.is_admin() and owner_id = (select auth.uid()));
create policy contacts_admin_update on public.client_contacts for update to authenticated using (public.is_admin() and owner_id = (select auth.uid())) with check (public.is_admin() and owner_id = (select auth.uid()));
create policy leads_admin_read on public.leads for select to authenticated using (public.is_admin() and owner_id = (select auth.uid()));
create policy leads_admin_insert on public.leads for insert to authenticated with check (public.is_admin() and owner_id = (select auth.uid()));
create policy leads_admin_update on public.leads for update to authenticated using (public.is_admin() and owner_id = (select auth.uid())) with check (public.is_admin() and owner_id = (select auth.uid()));
create policy history_admin_read on public.lead_status_history for select to authenticated using (public.is_admin() and owner_id = (select auth.uid()));
create policy activities_admin_read on public.activities for select to authenticated using (public.is_admin() and owner_id = (select auth.uid()));
create policy activities_admin_insert on public.activities for insert to authenticated with check (public.is_admin() and owner_id = (select auth.uid()));
create policy audit_admin_read on public.audit_events for select to authenticated using (public.is_admin() and owner_id = (select auth.uid()));

create policy clients_aal2_gate on public.clients as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2');
create policy contacts_aal2_gate on public.client_contacts as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2');
create policy leads_aal2_gate on public.leads as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2');
create policy history_aal2_gate on public.lead_status_history as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2');
create policy activities_aal2_gate on public.activities as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2');
create policy audit_aal2_gate on public.audit_events as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2');

-- Keep future objects closed by default where this migration role owns the
-- schema defaults; explicit grants above define this API surface.
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
