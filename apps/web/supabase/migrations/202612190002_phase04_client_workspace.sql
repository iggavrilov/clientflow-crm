-- Phase 04: client-centric case workspace.
-- Additive and transactional. Apply only after separate Phase 04.1 approval.

alter table public.clients
  add column first_name_latin text,
  add column last_name_latin text,
  add column date_of_birth date,
  add column date_of_birth_precision text not null default 'exact'
    check (date_of_birth_precision in ('exact','month','year','approximate')),
  add column place_of_birth text,
  add column residential_address text,
  add column nationality text,
  add column alternative_names text[] not null default '{}'::text[],
  add column historical_information_status text not null default 'unconfirmed'
    check (historical_information_status in ('unconfirmed','partially_confirmed','conflicting','confirmed')),
  add column case_workflow_key text not null default 'document_request'
    check (case_workflow_key in ('citizenship','archival_research','document_request')),
  add column case_state text not null default 'active'
    check (case_state in ('active','on_hold','cancelled','completed')),
  add column status_before_archive text
    check (status_before_archive is null or status_before_archive in ('prospect','active'));
create index clients_owner_case_state_idx on public.clients(owner_id, case_state) where status <> 'archived';

-- Keep the established atomic create-with-contacts RPC while accepting the
-- additive Phase 04 profile fields. Existing callers remain compatible.
create or replace function public.create_client_with_contacts(p_client jsonb, p_contacts jsonb default '[]'::jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_owner uuid := (select auth.uid()); v_client_id uuid; v_contact jsonb;
begin
  if v_owner is null or not public.is_admin() then
    raise exception 'administrator AAL2 access is required' using errcode = '42501';
  end if;
  if p_client is null or pg_catalog.jsonb_typeof(p_client) <> 'object'
     or p_contacts is null or pg_catalog.jsonb_typeof(p_contacts) <> 'array' then
    raise exception 'invalid client or contacts payload' using errcode = '22023';
  end if;
  if p_client ? 'alternative_names'
     and pg_catalog.jsonb_typeof(p_client->'alternative_names') <> 'array' then
    raise exception 'alternative names must be an array' using errcode = '22023';
  end if;
  if pg_catalog.btrim(coalesce(p_client->>'first_name','')) = ''
     and pg_catalog.btrim(coalesce(p_client->>'last_name','')) = ''
     and pg_catalog.jsonb_array_length(p_contacts) = 0 then
    raise exception 'a name or contact method is required' using errcode = '22023';
  end if;
  insert into public.clients (
    owner_id, first_name, last_name, patronymic, latin_name, country, city,
    preferred_language, preferred_channel, source, referral, inquiry_description,
    internal_notes, first_contact_at, last_contact_at, next_follow_up_at, status,
    first_name_latin, last_name_latin, date_of_birth, date_of_birth_precision,
    place_of_birth, residential_address, nationality, alternative_names,
    historical_information_status, case_workflow_key
  ) values (
    v_owner, coalesce(p_client->>'first_name',''), coalesce(p_client->>'last_name',''),
    nullif(pg_catalog.btrim(p_client->>'patronymic'),''), nullif(pg_catalog.btrim(p_client->>'latin_name'),''),
    nullif(pg_catalog.btrim(p_client->>'country'),''), nullif(pg_catalog.btrim(p_client->>'city'),''),
    coalesce(nullif(p_client->>'preferred_language',''),'ru'), nullif(p_client->>'preferred_channel',''),
    nullif(pg_catalog.btrim(p_client->>'source'),''), nullif(pg_catalog.btrim(p_client->>'referral'),''),
    nullif(pg_catalog.btrim(p_client->>'inquiry_description'),''), nullif(pg_catalog.btrim(p_client->>'internal_notes'),''),
    nullif(p_client->>'first_contact_at','')::timestamptz, nullif(p_client->>'last_contact_at','')::timestamptz,
    nullif(p_client->>'next_follow_up_at','')::timestamptz, 'prospect',
    nullif(pg_catalog.btrim(p_client->>'first_name_latin'),''), nullif(pg_catalog.btrim(p_client->>'last_name_latin'),''),
    nullif(p_client->>'date_of_birth','')::date, coalesce(nullif(p_client->>'date_of_birth_precision',''),'exact'),
    nullif(pg_catalog.btrim(p_client->>'place_of_birth'),''), nullif(pg_catalog.btrim(p_client->>'residential_address'),''),
    nullif(pg_catalog.btrim(p_client->>'nationality'),''),
    coalesce(array(select pg_catalog.btrim(x) from pg_catalog.jsonb_array_elements_text(coalesce(p_client->'alternative_names','[]'::jsonb)) x where pg_catalog.btrim(x)<>''), '{}'::text[]),
    coalesce(nullif(p_client->>'historical_information_status',''),'unconfirmed'),
    coalesce(nullif(p_client->>'case_workflow_key',''),'document_request')
  ) returning id into v_client_id;
  for v_contact in select value from pg_catalog.jsonb_array_elements(p_contacts) loop
    insert into public.client_contacts(owner_id,client_id,kind,value,normalized_value,label,is_primary)
    values(v_owner,v_client_id,v_contact->>'kind',v_contact->>'value',
      public.normalize_contact_value(v_contact->>'kind',v_contact->>'value'),
      nullif(pg_catalog.btrim(v_contact->>'label'),''),coalesce((v_contact->>'is_primary')::boolean,false));
  end loop;
  return v_client_id;
end;
$$;
alter function public.create_client_with_contacts(jsonb,jsonb) owner to postgres;
revoke all on function public.create_client_with_contacts(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.create_client_with_contacts(jsonb,jsonb) to authenticated;

create table public.case_stage_definitions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  workflow_key text not null check (workflow_key in ('citizenship','archival_research','document_request')),
  stage_key text not null check (stage_key ~ '^[a-z][a-z0-9_]*$'),
  label text not null check (length(btrim(label)) between 1 and 160),
  sort_order integer not null check (sort_order > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id),
  unique (owner_id, workflow_key, stage_key),
  unique (owner_id, workflow_key, sort_order)
);

create table public.client_case_stages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  workflow_key text not null check (workflow_key in ('citizenship','archival_research','document_request')),
  stage_key text not null check (stage_key ~ '^[a-z][a-z0-9_]*$'),
  label text not null check (length(btrim(label)) between 1 and 160),
  sort_order integer not null check (sort_order > 0),
  status text not null default 'pending'
    check (status in ('pending','in_progress','completed','skipped','not_applicable')),
  entered_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, client_id, owner_id),
  unique (client_id, workflow_key, stage_key),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict,
  check (completed_at is null or status = 'completed')
);
create unique index client_case_one_current_stage_idx
  on public.client_case_stages(client_id) where status = 'in_progress';
create index client_case_stages_owner_client_idx
  on public.client_case_stages(owner_id, client_id, sort_order);

create table public.institutions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 240),
  institution_type text not null default 'other' check (length(btrim(institution_type)) between 1 and 80),
  country text,
  city text,
  address text,
  website text,
  email text,
  phone text,
  department text,
  internal_notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);
create unique index institutions_owner_name_lower_unique on public.institutions(owner_id, lower(name));
create index institutions_owner_active_name_idx on public.institutions(owner_id, is_active, name);

create table public.service_catalog (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 200),
  category text not null default 'other' check (length(btrim(category)) between 1 and 80),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);
create unique index service_catalog_owner_name_lower_unique on public.service_catalog(owner_id, lower(name));
create index service_catalog_owner_active_name_idx on public.service_catalog(owner_id, is_active, name);

create table public.client_service_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  item_reference text not null check (item_reference ~ '^[0-9]+([.][0-9]+)*$'),
  parent_service_item_id uuid,
  service_catalog_id uuid,
  institution_id uuid,
  title text not null check (length(btrim(title)) between 1 and 240),
  category text not null default 'other' check (length(btrim(category)) between 1 and 80),
  description text,
  person_to_whom text,
  application_number text,
  date_ordered date,
  date_submitted date,
  expected_completion_date date,
  actual_receipt_date date,
  delivery_date date,
  status text not null default 'planned'
    check (status in ('planned','ordered','submitted','waiting_institution','received','preparing','completed','on_hold','cancelled')),
  internal_comments text,
  follow_up_at timestamptz,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, client_id, owner_id),
  unique (client_id, item_reference),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict,
  foreign key (parent_service_item_id, client_id, owner_id)
    references public.client_service_items(id, client_id, owner_id) on delete restrict,
  foreign key (service_catalog_id, owner_id) references public.service_catalog(id, owner_id) on delete restrict,
  foreign key (institution_id, owner_id) references public.institutions(id, owner_id) on delete restrict,
  check (parent_service_item_id is null or parent_service_item_id <> id)
);
create index client_service_items_owner_client_idx
  on public.client_service_items(owner_id, client_id, archived_at, created_at desc);
create index client_service_items_owner_status_due_idx
  on public.client_service_items(owner_id, status, expected_completion_date)
  where archived_at is null;
create index client_service_items_parent_idx
  on public.client_service_items(owner_id, client_id, parent_service_item_id)
  where parent_service_item_id is not null;

create table public.client_case_stage_history (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  case_stage_id uuid not null,
  old_status text,
  new_status text not null check (new_status in ('pending','in_progress','completed','skipped','not_applicable')),
  changed_by uuid references public.profiles(id) on delete restrict,
  reason text,
  changed_at timestamptz not null default now(),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict,
  foreign key (case_stage_id, client_id, owner_id)
    references public.client_case_stages(id, client_id, owner_id) on delete restrict,
  check (changed_by is null or changed_by = owner_id)
);
create index client_case_stage_history_owner_client_idx
  on public.client_case_stage_history(owner_id, client_id, changed_at desc);

create table public.client_service_status_history (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  service_item_id uuid not null,
  old_status text,
  new_status text not null check (new_status in ('planned','ordered','submitted','waiting_institution','received','preparing','completed','on_hold','cancelled')),
  changed_by uuid references public.profiles(id) on delete restrict,
  changed_at timestamptz not null default now(),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict,
  foreign key (service_item_id, client_id, owner_id)
    references public.client_service_items(id, client_id, owner_id) on delete restrict,
  check (changed_by is null or changed_by = owner_id)
);
create index client_service_status_history_owner_client_idx
  on public.client_service_status_history(owner_id, client_id, changed_at desc);

-- This user-facing timeline is separate from the immutable security audit log.
-- It stores event types and controlled status/field names only, never form text.
create table public.client_timeline_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  service_item_id uuid,
  event_type text not null check (event_type ~ '^[a-z][a-z0-9_]*$'),
  actor_id uuid references public.profiles(id) on delete restrict,
  metadata jsonb not null default '{}'::jsonb check (pg_column_size(metadata) <= 2048),
  created_at timestamptz not null default now(),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict,
  foreign key (service_item_id, client_id, owner_id)
    references public.client_service_items(id, client_id, owner_id) on delete restrict,
  check (actor_id is null or actor_id = owner_id)
);
create index client_timeline_owner_client_time_idx
  on public.client_timeline_events(owner_id, client_id, created_at desc);

-- Default workflows are data, scoped per administrator. Custom edits affect
-- future client snapshots only; existing client stages keep their label/order.
create function public.seed_default_case_workflows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.is_admin then
    insert into public.case_stage_definitions(owner_id, workflow_key, stage_key, label, sort_order)
    values
      (new.id,'citizenship','assessment','Первичная оценка',10),
      (new.id,'citizenship','family_information','Сбор информации о клиенте и семье',20),
      (new.id,'citizenship','archival_research','Архивный и генеалогический поиск',30),
      (new.id,'citizenship','document_retrieval','Получение необходимых документов',40),
      (new.id,'citizenship','legalization','Апостили, переводы и нотариальное оформление',50),
      (new.id,'citizenship','submission_or_delivery','Подача заявления или передача документов',60),
      (new.id,'citizenship','completed','Завершено',70),
      (new.id,'archival_research','assessment','Первичная оценка',10),
      (new.id,'archival_research','family_information','Сбор информации и источников',20),
      (new.id,'archival_research','research','Архивное и генеалогическое исследование',30),
      (new.id,'archival_research','document_retrieval','Получение архивных документов',40),
      (new.id,'archival_research','preparation','Проверка и подготовка материалов',50),
      (new.id,'archival_research','delivery','Передача результатов клиенту',60),
      (new.id,'archival_research','completed','Завершено',70),
      (new.id,'document_request','assessment','Первичная оценка',10),
      (new.id,'document_request','request','Запрос документа в учреждении',20),
      (new.id,'document_request','preparation','Проверка и подготовка документа',30),
      (new.id,'document_request','delivery','Передача документа клиенту',40),
      (new.id,'document_request','completed','Завершено',50)
    on conflict (owner_id, workflow_key, stage_key) do nothing;
  end if;
  return new;
end;
$$;
alter function public.seed_default_case_workflows() owner to postgres;
revoke all on function public.seed_default_case_workflows() from public, anon, authenticated;
create trigger profiles_seed_case_workflows
  after insert or update of is_admin on public.profiles
  for each row execute function public.seed_default_case_workflows();

-- Seed existing administrators without altering roles or existing profile data.
insert into public.case_stage_definitions(owner_id, workflow_key, stage_key, label, sort_order)
select p.id, d.workflow_key, d.stage_key, d.label, d.sort_order
from public.profiles p
cross join (values
  ('citizenship','assessment','Первичная оценка',10),('citizenship','family_information','Сбор информации о клиенте и семье',20),
  ('citizenship','archival_research','Архивный и генеалогический поиск',30),('citizenship','document_retrieval','Получение необходимых документов',40),
  ('citizenship','legalization','Апостили, переводы и нотариальное оформление',50),('citizenship','submission_or_delivery','Подача заявления или передача документов',60),
  ('citizenship','completed','Завершено',70),
  ('archival_research','assessment','Первичная оценка',10),('archival_research','family_information','Сбор информации и источников',20),
  ('archival_research','research','Архивное и генеалогическое исследование',30),('archival_research','document_retrieval','Получение архивных документов',40),
  ('archival_research','preparation','Проверка и подготовка материалов',50),('archival_research','delivery','Передача результатов клиенту',60),('archival_research','completed','Завершено',70),
  ('document_request','assessment','Первичная оценка',10),('document_request','request','Запрос документа в учреждении',20),
  ('document_request','preparation','Проверка и подготовка документа',30),('document_request','delivery','Передача документа клиенту',40),('document_request','completed','Завершено',50)
) as d(workflow_key,stage_key,label,sort_order)
where p.is_admin
on conflict (owner_id, workflow_key, stage_key) do nothing;

-- Stage initialization runs only for new clients. Backfill existing active
-- clients below before adding this trigger to avoid emitting fabricated history.
create function public.initialize_client_case_stages()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_first text;
begin
  if new.status = 'archived' then return new; end if;
  select d.stage_key into v_first
  from public.case_stage_definitions d
  where d.owner_id = new.owner_id and d.workflow_key = new.case_workflow_key and d.is_active
  order by d.sort_order limit 1;
  if v_first is null then
    raise exception 'active case workflow has no stages' using errcode = '23514';
  end if;
  insert into public.client_case_stages(owner_id, client_id, workflow_key, stage_key, label, sort_order, status, entered_at)
  select new.owner_id, new.id, d.workflow_key, d.stage_key, d.label, d.sort_order,
         case when d.stage_key = v_first then 'in_progress' else 'pending' end,
         case when d.stage_key = v_first then pg_catalog.clock_timestamp() else null end
  from public.case_stage_definitions d
  where d.owner_id = new.owner_id and d.workflow_key = new.case_workflow_key and d.is_active
  order by d.sort_order;
  return new;
end;
$$;
alter function public.initialize_client_case_stages() owner to postgres;
revoke all on function public.initialize_client_case_stages() from public, anon, authenticated;

create function public.prevent_case_workflow_switch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.case_workflow_key is distinct from new.case_workflow_key
     and exists (select 1 from public.client_case_stages s where s.client_id=old.id and s.owner_id=old.owner_id) then
    raise exception 'case workflow is fixed after initialization' using errcode = '22023';
  end if;
  return new;
end;
$$;
alter function public.prevent_case_workflow_switch() owner to postgres;
revoke all on function public.prevent_case_workflow_switch() from public, anon, authenticated;
create trigger clients_case_workflow_immutable before update of case_workflow_key on public.clients
  for each row execute function public.prevent_case_workflow_switch();

create function public.preserve_client_status_on_archive()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status <> 'archived' and new.status = 'archived' then
    new.status_before_archive := old.status;
    new.archived_at := coalesce(new.archived_at, pg_catalog.clock_timestamp());
  elsif old.status = 'archived' and new.status <> 'archived' then
    if new.status = 'prospect' and old.status_before_archive is not null then
      new.status := old.status_before_archive;
    end if;
    new.status_before_archive := null;
    new.archived_at := null;
  end if;
  return new;
end;
$$;
alter function public.preserve_client_status_on_archive() owner to postgres;
revoke all on function public.preserve_client_status_on_archive() from public, anon, authenticated;
create trigger clients_preserve_status_archive before update of status on public.clients
  for each row execute function public.preserve_client_status_on_archive();

-- Initial snapshots keep the development history intact and do not reset or
-- rewrite client numbers/references. The first stage is marked current now;
-- prior stage completion is never inferred.
insert into public.client_case_stages(owner_id, client_id, workflow_key, stage_key, label, sort_order, status, entered_at)
select c.owner_id, c.id, c.case_workflow_key, d.stage_key, d.label, d.sort_order,
       case when d.sort_order = (select min(d2.sort_order) from public.case_stage_definitions d2 where d2.owner_id=c.owner_id and d2.workflow_key=c.case_workflow_key and d2.is_active) then 'in_progress' else 'pending' end,
       case when d.sort_order = (select min(d2.sort_order) from public.case_stage_definitions d2 where d2.owner_id=c.owner_id and d2.workflow_key=c.case_workflow_key and d2.is_active) then pg_catalog.clock_timestamp() else null end
from public.clients c
join public.case_stage_definitions d on d.owner_id=c.owner_id and d.workflow_key=c.case_workflow_key and d.is_active
where c.status <> 'archived'
on conflict (client_id, workflow_key, stage_key) do nothing;

create function public.validate_client_case_stage_transition()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.status is distinct from new.status then
    if old.status = 'completed' and new.status not in ('in_progress','skipped','not_applicable') then
      raise exception 'completed stage must be explicitly reopened before changing it' using errcode = '22023';
    end if;
    if new.status = 'in_progress' then new.entered_at := pg_catalog.clock_timestamp(); end if;
    if new.status = 'completed' and new.completed_at is null then new.completed_at := pg_catalog.clock_timestamp(); end if;
    if new.status <> 'completed' then new.completed_at := null; end if;
  elsif tg_op = 'INSERT' then
    if new.status = 'in_progress' and new.entered_at is null then new.entered_at := pg_catalog.clock_timestamp(); end if;
    if new.status = 'completed' and new.completed_at is null then new.completed_at := pg_catalog.clock_timestamp(); end if;
  end if;
  return new;
end;
$$;
alter function public.validate_client_case_stage_transition() owner to postgres;
revoke all on function public.validate_client_case_stage_transition() from public, anon, authenticated;
create trigger client_case_stage_validate before insert or update on public.client_case_stages
  for each row execute function public.validate_client_case_stage_transition();

create function public.record_client_case_stage_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_old text; v_actor uuid := (select auth.uid());
begin
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return new; end if;
  if tg_op = 'UPDATE' then v_old := old.status; end if;
  insert into public.client_case_stage_history(owner_id, client_id, case_stage_id, old_status, new_status, changed_by)
  values (new.owner_id, new.client_id, new.id, v_old, new.status,
          case when v_actor = new.owner_id then v_actor else null end);
  if new.status = 'in_progress' or tg_op = 'UPDATE' then
    insert into public.client_timeline_events(owner_id, client_id, event_type, actor_id, metadata)
    values (new.owner_id, new.client_id, 'case_stage_changed',
            case when v_actor = new.owner_id then v_actor else null end,
            jsonb_build_object('stage_key',new.stage_key,'stage_label',new.label,'old_status',v_old,'new_status',new.status));
  end if;
  return new;
end;
$$;
alter function public.record_client_case_stage_change() owner to postgres;
revoke all on function public.record_client_case_stage_change() from public, anon, authenticated;
create trigger client_case_stage_history_after_change after insert or update of status on public.client_case_stages
  for each row execute function public.record_client_case_stage_change();

create function public.validate_service_item_parent()
returns trigger language plpgsql set search_path = '' as $$
declare v_cycle boolean; v_parent_ref text;
begin
  if tg_op = 'UPDATE' and old.item_reference is distinct from new.item_reference
     and exists (select 1 from public.client_service_items child where child.parent_service_item_id=old.id) then
    raise exception 'parent reference cannot change while child items exist' using errcode = '23514';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.client_id::text,0));
  if new.parent_service_item_id is null then return new; end if;
  if new.parent_service_item_id = new.id then
    raise exception 'a service item cannot be its own parent' using errcode = '23514';
  end if;
  with recursive ancestors(id, parent_id) as (
    select i.id, i.parent_service_item_id
    from public.client_service_items i
    where i.id = new.parent_service_item_id and i.client_id = new.client_id and i.owner_id = new.owner_id
    union all
    select parent.id, parent.parent_service_item_id
    from public.client_service_items parent join ancestors child on parent.id = child.parent_id
    where parent.client_id = new.client_id and parent.owner_id = new.owner_id
  ) select exists(select 1 from ancestors where id = new.id) into v_cycle;
  if v_cycle then raise exception 'service item relationship would create a cycle' using errcode = '23514'; end if;
  select i.item_reference into v_parent_ref from public.client_service_items i
  where i.id=new.parent_service_item_id and i.client_id=new.client_id and i.owner_id=new.owner_id;
  if v_parent_ref is null or pg_catalog.left(new.item_reference,pg_catalog.length(v_parent_ref)+1) <> v_parent_ref || '.' then
    raise exception 'child reference must extend its parent reference' using errcode = '23514';
  end if;
  return new;
end;
$$;
alter function public.validate_service_item_parent() owner to postgres;
revoke all on function public.validate_service_item_parent() from public, anon, authenticated;
create trigger client_service_item_parent_guard before insert or update of parent_service_item_id, client_id, owner_id, item_reference
  on public.client_service_items for each row execute function public.validate_service_item_parent();

create function public.create_client_service_item(
  p_client_id uuid,
  p_title text,
  p_category text default 'other',
  p_service_catalog_id uuid default null,
  p_institution_id uuid default null,
  p_parent_service_item_id uuid default null,
  p_description text default null,
  p_person_to_whom text default null,
  p_application_number text default null,
  p_date_ordered date default null,
  p_date_submitted date default null,
  p_expected_completion_date date default null,
  p_actual_receipt_date date default null,
  p_delivery_date date default null,
  p_status text default 'planned',
  p_internal_comments text default null,
  p_follow_up_at timestamptz default null,
  p_priority text default 'normal'
)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_owner uuid := (select auth.uid());
  v_parent_ref text;
  v_ref text;
  v_depth integer;
  v_next integer;
  v_root integer;
  v_id uuid;
begin
  if v_owner is null or not public.is_admin() then
    raise exception 'administrator AAL2 access is required' using errcode = '42501';
  end if;
  if pg_catalog.btrim(coalesce(p_title,'')) = '' then
    raise exception 'service title is required' using errcode = '22023';
  end if;
  if not exists(select 1 from public.clients c where c.id=p_client_id and c.owner_id=v_owner and c.status <> 'archived') then
    raise exception 'client is unavailable' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_client_id::text,0));
  if p_parent_service_item_id is null then
    select coalesce(max(pg_catalog.split_part(i.item_reference,'.',1)::integer),0)+1 into v_root
    from public.client_service_items i where i.client_id=p_client_id and i.owner_id=v_owner;
    v_ref := v_root::text || '.0';
  else
    select i.item_reference into v_parent_ref
    from public.client_service_items i
    where i.id=p_parent_service_item_id and i.client_id=p_client_id and i.owner_id=v_owner and i.archived_at is null;
    if v_parent_ref is null then raise exception 'parent service item is unavailable' using errcode = '42501'; end if;
    v_depth := pg_catalog.cardinality(pg_catalog.string_to_array(v_parent_ref,'.'));
    select coalesce(max(pg_catalog.split_part(i.item_reference,'.',v_depth+1)::integer),0)+1 into v_next
    from public.client_service_items i
    where i.client_id=p_client_id and i.owner_id=v_owner
      and pg_catalog.left(i.item_reference,pg_catalog.length(v_parent_ref)+1)=v_parent_ref||'.'
      and pg_catalog.cardinality(pg_catalog.string_to_array(i.item_reference,'.'))=v_depth+1;
    v_ref := v_parent_ref || '.' || v_next::text;
  end if;
  insert into public.client_service_items(
    owner_id,client_id,item_reference,parent_service_item_id,service_catalog_id,institution_id,
    title,category,description,person_to_whom,application_number,date_ordered,date_submitted,
    expected_completion_date,actual_receipt_date,delivery_date,status,internal_comments,follow_up_at,priority
  ) values(
    v_owner,p_client_id,v_ref,p_parent_service_item_id,p_service_catalog_id,p_institution_id,
    pg_catalog.btrim(p_title),coalesce(nullif(pg_catalog.btrim(p_category),''),'other'),p_description,p_person_to_whom,p_application_number,
    p_date_ordered,p_date_submitted,p_expected_completion_date,p_actual_receipt_date,p_delivery_date,
    coalesce(p_status,'planned'),p_internal_comments,p_follow_up_at,coalesce(p_priority,'normal')
  ) returning id into v_id;
  return v_id;
end;
$$;
alter function public.create_client_service_item(uuid,text,text,uuid,uuid,uuid,text,text,text,date,date,date,date,date,text,text,timestamptz,text) owner to postgres;
revoke all on function public.create_client_service_item(uuid,text,text,uuid,uuid,uuid,text,text,text,date,date,date,date,date,text,text,timestamptz,text) from public, anon, authenticated;
grant execute on function public.create_client_service_item(uuid,text,text,uuid,uuid,uuid,text,text,text,date,date,date,date,date,text,text,timestamptz,text) to authenticated;

create function public.touch_phase04_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := pg_catalog.clock_timestamp(); return new; end;
$$;
alter function public.touch_phase04_updated_at() owner to postgres;
revoke all on function public.touch_phase04_updated_at() from public, anon, authenticated;
create trigger case_stage_definitions_touch before update on public.case_stage_definitions for each row execute function public.touch_phase04_updated_at();
create trigger client_case_stages_touch before update on public.client_case_stages for each row execute function public.touch_phase04_updated_at();
create trigger institutions_touch before update on public.institutions for each row execute function public.touch_phase04_updated_at();
create trigger service_catalog_touch before update on public.service_catalog for each row execute function public.touch_phase04_updated_at();
create trigger client_service_items_touch before update on public.client_service_items for each row execute function public.touch_phase04_updated_at();

create function public.record_client_timeline_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := (select auth.uid()); v_type text; v_client uuid; v_owner uuid; v_meta jsonb := '{}'::jsonb; v_service uuid;
begin
  if tg_table_name = 'clients' then
    v_client := case when tg_op='DELETE' then old.id else new.id end;
    v_owner := case when tg_op='DELETE' then old.owner_id else new.owner_id end;
    if tg_op='INSERT' then v_type := 'client_created'; v_meta := jsonb_build_object('client_reference',new.client_reference);
    elsif old.status is distinct from new.status and new.status='archived' then v_type := 'client_archived';
    elsif old.status='archived' and new.status<>'archived' then v_type := 'client_restored';
    elsif old.case_state is distinct from new.case_state then
      v_type := 'case_state_changed';
      v_meta := jsonb_build_object('old_state',old.case_state,'new_state',new.case_state);
    else v_type := 'client_updated'; end if;
  elsif tg_table_name = 'client_case_stages' then
    v_client := new.client_id; v_owner := new.owner_id; v_type := 'case_stage_changed';
    v_meta := jsonb_build_object('stage_key',new.stage_key,'stage_label',new.label,'new_status',new.status);
  else
    v_client := case when tg_op='DELETE' then old.client_id else new.client_id end;
    v_owner := case when tg_op='DELETE' then old.owner_id else new.owner_id end;
    v_service := case when tg_op='DELETE' then old.id else new.id end;
    if tg_op='INSERT' then v_type := 'service_item_created';
    elsif old.archived_at is null and new.archived_at is not null then v_type := 'service_item_archived';
    elsif old.archived_at is not null and new.archived_at is null then v_type := 'service_item_restored';
    elsif old.status is distinct from new.status then v_type := 'service_item_status_changed';
    else v_type := 'service_item_updated'; end if;
    v_meta := jsonb_build_object('item_reference',new.item_reference,'category',new.category,'status',new.status);
  end if;
  insert into public.client_timeline_events(owner_id,client_id,service_item_id,event_type,actor_id,metadata)
  values(v_owner,v_client,v_service,v_type,case when v_actor=v_owner then v_actor else null end,v_meta);
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
alter function public.record_client_timeline_event() owner to postgres;
revoke all on function public.record_client_timeline_event() from public, anon, authenticated;
create trigger clients_phase04_timeline after insert or update on public.clients for each row execute function public.record_client_timeline_event();
create trigger service_items_phase04_timeline after insert or update on public.client_service_items for each row execute function public.record_client_timeline_event();

create function public.record_service_item_status_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := (select auth.uid()); v_old text;
begin
  if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
  if tg_op='UPDATE' then v_old := old.status; end if;
  insert into public.client_service_status_history(owner_id,client_id,service_item_id,old_status,new_status,changed_by)
  values(new.owner_id,new.client_id,new.id,v_old,new.status,case when v_actor=new.owner_id then v_actor else null end);
  return new;
end;
$$;
alter function public.record_service_item_status_change() owner to postgres;
revoke all on function public.record_service_item_status_change() from public, anon, authenticated;
create trigger client_service_item_status_history after insert or update of status on public.client_service_items
  for each row execute function public.record_service_item_status_change();

create function public.capture_phase04_audit_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_owner uuid; v_target uuid; v_action text := lower(tg_op); v_actor uuid := (select auth.uid()); v_meta jsonb := '{}'::jsonb;
begin
  v_row := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_owner := (v_row->>'owner_id')::uuid; v_target := (v_row->>'id')::uuid;
  if tg_table_name='client_case_stages' then v_meta := jsonb_build_object('stage_key',v_row->>'stage_key','status',v_row->>'status');
  elsif tg_table_name='client_service_items' then v_meta := jsonb_build_object('item_reference',v_row->>'item_reference','category',v_row->>'category','status',v_row->>'status');
  elsif tg_table_name='case_stage_definitions' then v_meta := jsonb_build_object('workflow_key',v_row->>'workflow_key','stage_key',v_row->>'stage_key','active',v_row->>'is_active');
  elsif tg_table_name='service_catalog' then v_meta := jsonb_build_object('category',v_row->>'category','active',v_row->>'is_active');
  elsif tg_table_name='institutions' then v_meta := jsonb_build_object('institution_type',v_row->>'institution_type','active',v_row->>'is_active');
  end if;
  insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
  values(v_owner,case when v_actor=v_owner then v_actor else null end,v_action,tg_table_name,v_target,v_meta);
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
alter function public.capture_phase04_audit_event() owner to postgres;
revoke all on function public.capture_phase04_audit_event() from public, anon, authenticated;
create trigger case_stage_definitions_audit after insert or update on public.case_stage_definitions for each row execute function public.capture_phase04_audit_event();
create trigger client_case_stages_audit after insert or update on public.client_case_stages for each row execute function public.capture_phase04_audit_event();
create trigger service_catalog_audit after insert or update on public.service_catalog for each row execute function public.capture_phase04_audit_event();
create trigger institutions_audit after insert or update on public.institutions for each row execute function public.capture_phase04_audit_event();
create trigger client_service_items_audit after insert or update on public.client_service_items for each row execute function public.capture_phase04_audit_event();

create function public.reject_phase04_delete()
returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'record is retained; archive or deactivate it instead'; end;
$$;
alter function public.reject_phase04_delete() owner to postgres;
revoke all on function public.reject_phase04_delete() from public, anon, authenticated;
create trigger client_service_items_no_delete before delete on public.client_service_items for each row execute function public.reject_phase04_delete();
create trigger institutions_no_delete before delete on public.institutions for each row execute function public.reject_phase04_delete();
create trigger service_catalog_no_delete before delete on public.service_catalog for each row execute function public.reject_phase04_delete();
create trigger client_case_stages_no_delete before delete on public.client_case_stages for each row execute function public.reject_phase04_delete();
create trigger case_stage_definitions_no_delete before delete on public.case_stage_definitions for each row execute function public.reject_phase04_delete();

-- Defaults for newly inserted clients. Added after the backfill so migration
-- snapshots do not fabricate user audit/timeline events.
create trigger clients_initialize_case_stages after insert on public.clients
  for each row execute function public.initialize_client_case_stages();
create trigger clients_initialize_restored_case_stages after update of status on public.clients
  for each row when (old.status='archived' and new.status<>'archived')
  execute function public.initialize_client_case_stages();

-- A migration baseline marks the currently active stage for existing clients.
insert into public.client_case_stage_history(owner_id,client_id,case_stage_id,old_status,new_status,changed_by,reason)
select s.owner_id,s.client_id,s.id,null,s.status,null,'Initial Phase 04 stage snapshot; prior progress was not inferred.'
from public.client_case_stages s
where s.status='in_progress'
  and not exists(select 1 from public.client_case_stage_history h where h.case_stage_id=s.id);

-- RLS: every exposed table is owner/AAL2-scoped. Data API grants are explicit.
alter table public.case_stage_definitions enable row level security;
alter table public.client_case_stages enable row level security;
alter table public.client_case_stage_history enable row level security;
alter table public.institutions enable row level security;
alter table public.service_catalog enable row level security;
alter table public.client_service_items enable row level security;
alter table public.client_service_status_history enable row level security;
alter table public.client_timeline_events enable row level security;

revoke all on public.case_stage_definitions, public.client_case_stages, public.client_case_stage_history,
  public.institutions, public.service_catalog, public.client_service_items,
  public.client_service_status_history, public.client_timeline_events from public, anon, authenticated;
grant select, insert, update on public.case_stage_definitions, public.institutions, public.service_catalog,
  public.client_case_stages, public.client_service_items to authenticated;
grant select on public.client_case_stage_history, public.client_service_status_history,
  public.client_timeline_events to authenticated;

create policy case_stage_definitions_owner on public.case_stage_definitions for all to authenticated
  using (public.is_admin() and owner_id=(select auth.uid()))
  with check (public.is_admin() and owner_id=(select auth.uid()));
create policy client_case_stages_owner on public.client_case_stages for all to authenticated
  using (public.is_admin() and owner_id=(select auth.uid()))
  with check (public.is_admin() and owner_id=(select auth.uid()));
create policy client_case_stage_history_owner_read on public.client_case_stage_history for select to authenticated
  using (public.is_admin() and owner_id=(select auth.uid()));
create policy institutions_owner on public.institutions for all to authenticated
  using (public.is_admin() and owner_id=(select auth.uid()))
  with check (public.is_admin() and owner_id=(select auth.uid()));
create policy service_catalog_owner on public.service_catalog for all to authenticated
  using (public.is_admin() and owner_id=(select auth.uid()))
  with check (public.is_admin() and owner_id=(select auth.uid()));
create policy client_service_items_owner on public.client_service_items for all to authenticated
  using (public.is_admin() and owner_id=(select auth.uid()))
  with check (public.is_admin() and owner_id=(select auth.uid()));
create policy client_service_status_history_owner_read on public.client_service_status_history for select to authenticated
  using (public.is_admin() and owner_id=(select auth.uid()));
create policy client_timeline_events_owner_read on public.client_timeline_events for select to authenticated
  using (public.is_admin() and owner_id=(select auth.uid()));

create policy case_stage_definitions_aal2_gate on public.case_stage_definitions as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy client_case_stages_aal2_gate on public.client_case_stages as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy client_case_stage_history_aal2_gate on public.client_case_stage_history as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy institutions_aal2_gate on public.institutions as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy service_catalog_aal2_gate on public.service_catalog as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy client_service_items_aal2_gate on public.client_service_items as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy client_service_status_history_aal2_gate on public.client_service_status_history as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy client_timeline_events_aal2_gate on public.client_timeline_events as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');

alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
