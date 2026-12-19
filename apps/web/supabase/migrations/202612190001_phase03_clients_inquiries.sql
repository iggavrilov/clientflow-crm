-- Phase 03: client and incoming-request foundation.
-- Apply through the Supabase migration runner only after explicit owner approval.
-- This migration is additive and must run atomically.

alter table public.clients
  add column client_number bigint generated always as identity,
  add column latin_name text,
  add column preferred_channel text check (
    preferred_channel is null or preferred_channel in ('phone','email','whatsapp','telegram','viber','facebook','other')
  );

alter table public.clients
  add column client_reference text generated always as (
    'CL-' || lpad(client_number::text, greatest(6, length(client_number::text)), '0')
  ) stored;

alter table public.clients
  add column search_document tsvector generated always as (
    setweight(pg_catalog.to_tsvector('simple'::pg_catalog.regconfig,
      coalesce('CL-' || lpad(client_number::text, greatest(6, length(client_number::text)), '0'), '') || ' ' ||
      coalesce(first_name, '') || ' ' || coalesce(last_name, '') || ' ' ||
      coalesce(patronymic, '') || ' ' || coalesce(latin_name, '') || ' ' ||
      coalesce(country, '') || ' ' || coalesce(city, '') || ' ' ||
      coalesce(source, '') || ' ' || coalesce(referral, '')
    ), 'A')
  ) stored;

create unique index clients_client_reference_unique on public.clients(client_reference);
create index clients_search_document_idx on public.clients using gin(search_document);
create index clients_owner_follow_up_idx on public.clients(owner_id, next_follow_up_at)
  where next_follow_up_at is not null and status <> 'archived';

-- Existing clients already receive updated_at writes through this trigger; the
-- column was absent from the original table definition.
alter table public.client_contacts
  add column updated_at timestamptz not null default now();

alter table public.leads
  add column initial_assessment text,
  add column internal_notes text,
  add column next_follow_up_at timestamptz,
  add column converted_at timestamptz;

create index leads_owner_follow_up_idx on public.leads(owner_id, next_follow_up_at)
  where next_follow_up_at is not null and status not in ('converted','rejected','closed');

create index client_contacts_duplicate_candidates_idx
  on public.client_contacts(owner_id, kind, normalized_value);

create function public.normalize_contact_value(p_kind text, p_value text)
returns text
language sql immutable strict
set search_path = ''
as $$
  select case
    when p_kind = 'email' then lower(pg_catalog.regexp_replace(pg_catalog.btrim(p_value), '[[:space:]]+', '', 'g'))
    when p_kind in ('phone','whatsapp','viber') then pg_catalog.regexp_replace(p_value, '[^0-9]', '', 'g')
    when p_kind = 'telegram' then pg_catalog.regexp_replace(lower(pg_catalog.btrim(p_value)), '^@', '')
    when p_kind = 'facebook' then lower(pg_catalog.btrim(p_value))
    else lower(pg_catalog.regexp_replace(pg_catalog.btrim(p_value), '[[:space:]]+', ' ', 'g'))
  end;
$$;
alter function public.normalize_contact_value(text, text) owner to postgres;
revoke all on function public.normalize_contact_value(text, text) from public, anon, authenticated;
grant execute on function public.normalize_contact_value(text, text) to authenticated;

do $$
begin
  if exists (
    select 1
    from public.client_contacts c
    group by c.client_id, c.kind, public.normalize_contact_value(c.kind, c.value)
    having count(*) > 1
  ) then
    raise exception 'existing client contacts contain normalized duplicates; review them before applying Phase 03';
  end if;
end;
$$;

-- Backfill normalized values through the same audit/timestamp triggers as normal
-- writes. Audit metadata contains only the contact kind, never its value.
update public.client_contacts
set normalized_value = public.normalize_contact_value(kind, value)
where normalized_value is distinct from public.normalize_contact_value(kind, value);

create function public.normalize_client_contact_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.normalized_value := public.normalize_contact_value(new.kind, new.value);
  return new;
end;
$$;
alter function public.normalize_client_contact_before_write() owner to postgres;
revoke all on function public.normalize_client_contact_before_write() from public, anon, authenticated;
create trigger client_contacts_normalize_before_write
  before insert or update on public.client_contacts
  for each row execute function public.normalize_client_contact_before_write();

with ranked_primary_contacts as (
  select id, row_number() over (partition by client_id order by created_at, id) as contact_rank
  from public.client_contacts
  where is_primary
)
update public.client_contacts c
set is_primary = false
from ranked_primary_contacts r
where r.id = c.id and r.contact_rank > 1;

create unique index client_contacts_one_primary_per_client_idx
  on public.client_contacts(client_id) where is_primary;

create function public.keep_one_primary_client_contact()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.is_primary then
    if new.owner_id is distinct from (select auth.uid()) then
      raise exception 'contact owner must match the authenticated owner' using errcode = '42501';
    end if;
    update public.client_contacts
      set is_primary = false
      where owner_id = new.owner_id
        and client_id = new.client_id
        and id <> new.id
        and is_primary;
  end if;
  return new;
end;
$$;
alter function public.keep_one_primary_client_contact() owner to postgres;
revoke all on function public.keep_one_primary_client_contact() from public, anon, authenticated;
create trigger client_contacts_keep_one_primary
  before insert or update of is_primary on public.client_contacts
  for each row execute function public.keep_one_primary_client_contact();

create function public.create_client_with_contacts(p_client jsonb, p_contacts jsonb default '[]'::jsonb)
returns uuid
language plpgsql security invoker
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_client_id uuid;
  v_contact jsonb;
begin
  if v_owner is null or not public.is_admin() then
    raise exception 'administrator AAL2 access is required' using errcode = '42501';
  end if;
  if p_client is null or pg_catalog.jsonb_typeof(p_client) <> 'object' then
    raise exception 'client data must be an object' using errcode = '22023';
  end if;
  if p_contacts is null or pg_catalog.jsonb_typeof(p_contacts) <> 'array' then
    raise exception 'contacts must be an array' using errcode = '22023';
  end if;
  if pg_catalog.btrim(coalesce(p_client->>'first_name','')) = ''
     and pg_catalog.btrim(coalesce(p_client->>'last_name','')) = ''
     and pg_catalog.jsonb_array_length(p_contacts) = 0 then
    raise exception 'a name or contact method is required' using errcode = '22023';
  end if;

  insert into public.clients (
    owner_id, first_name, last_name, patronymic, latin_name, country, city,
    preferred_language, preferred_channel, source, referral,
    inquiry_description, internal_notes, first_contact_at, last_contact_at,
    next_follow_up_at, status
  ) values (
    v_owner,
    coalesce(p_client->>'first_name',''),
    coalesce(p_client->>'last_name',''),
    nullif(pg_catalog.btrim(p_client->>'patronymic'),''),
    nullif(pg_catalog.btrim(p_client->>'latin_name'),''),
    nullif(pg_catalog.btrim(p_client->>'country'),''),
    nullif(pg_catalog.btrim(p_client->>'city'),''),
    coalesce(nullif(p_client->>'preferred_language',''),'ru'),
    nullif(p_client->>'preferred_channel',''),
    nullif(pg_catalog.btrim(p_client->>'source'),''),
    nullif(pg_catalog.btrim(p_client->>'referral'),''),
    nullif(pg_catalog.btrim(p_client->>'inquiry_description'),''),
    nullif(pg_catalog.btrim(p_client->>'internal_notes'),''),
    nullif(p_client->>'first_contact_at','')::timestamptz,
    nullif(p_client->>'last_contact_at','')::timestamptz,
    nullif(p_client->>'next_follow_up_at','')::timestamptz,
    'prospect'
  ) returning id into v_client_id;

  for v_contact in select value from pg_catalog.jsonb_array_elements(p_contacts)
  loop
    insert into public.client_contacts(owner_id, client_id, kind, value, normalized_value, label, is_primary)
    values (
      v_owner, v_client_id, v_contact->>'kind', v_contact->>'value',
      public.normalize_contact_value(v_contact->>'kind', v_contact->>'value'),
      nullif(pg_catalog.btrim(v_contact->>'label'),''),
      coalesce((v_contact->>'is_primary')::boolean, false)
    );
  end loop;

  return v_client_id;
end;
$$;
alter function public.create_client_with_contacts(jsonb, jsonb) owner to postgres;
revoke all on function public.create_client_with_contacts(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_client_with_contacts(jsonb, jsonb) to authenticated;

create function public.create_incoming_request(
  p_client_id uuid,
  p_new_client jsonb,
  p_contacts jsonb,
  p_source text,
  p_inquiry text,
  p_initial_assessment text,
  p_internal_notes text,
  p_next_follow_up_at timestamptz
)
returns table(client_id uuid, lead_id uuid)
language plpgsql security invoker
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_client_id uuid;
  v_lead_id uuid;
begin
  if v_owner is null or not public.is_admin() then
    raise exception 'administrator AAL2 access is required' using errcode = '42501';
  end if;
  if (p_client_id is null) = (p_new_client is null) then
    raise exception 'provide exactly one existing client or new client' using errcode = '22023';
  end if;

  if p_client_id is not null then
    select c.id into v_client_id
      from public.clients c
      where c.id = p_client_id and c.owner_id = v_owner and c.status <> 'archived';
    if v_client_id is null then
      raise exception 'client is unavailable' using errcode = '42501';
    end if;
  else
    v_client_id := public.create_client_with_contacts(p_new_client, coalesce(p_contacts,'[]'::jsonb));
  end if;

  insert into public.leads(
    owner_id, client_id, source, inquiry, initial_assessment,
    internal_notes, next_follow_up_at, status
  ) values (
    v_owner, v_client_id, nullif(pg_catalog.btrim(p_source),''),
    coalesce(p_inquiry,''), nullif(pg_catalog.btrim(p_initial_assessment),''),
    nullif(pg_catalog.btrim(p_internal_notes),''), p_next_follow_up_at, 'new_inquiry'
  ) returning id into v_lead_id;

  return query select v_client_id, v_lead_id;
end;
$$;
alter function public.create_incoming_request(uuid, jsonb, jsonb, text, text, text, text, timestamptz) owner to postgres;
revoke all on function public.create_incoming_request(uuid, jsonb, jsonb, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.create_incoming_request(uuid, jsonb, jsonb, text, text, text, text, timestamptz) to authenticated;

create function public.convert_incoming_request(p_lead_id uuid)
returns table(lead_id uuid, client_id uuid)
language plpgsql security invoker
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_client_id uuid;
begin
  if v_owner is null or not public.is_admin() then
    raise exception 'administrator AAL2 access is required' using errcode = '42501';
  end if;
  select l.client_id into v_client_id
    from public.leads l
    where l.id = p_lead_id and l.owner_id = v_owner
      and l.client_id is not null and l.status not in ('converted','rejected','closed')
    for update;
  if v_client_id is null then
    raise exception 'request cannot be converted' using errcode = '22023';
  end if;

  update public.clients set status = 'active' where id = v_client_id and owner_id = v_owner;
  update public.leads set status = 'converted', converted_at = pg_catalog.clock_timestamp()
    where id = p_lead_id and owner_id = v_owner;
  return query select p_lead_id, v_client_id;
end;
$$;
alter function public.convert_incoming_request(uuid) owner to postgres;
revoke all on function public.convert_incoming_request(uuid) from public, anon, authenticated;
grant execute on function public.convert_incoming_request(uuid) to authenticated;
