-- Phase 06: private client documents. Local remediation version; do not apply
-- until development preflight passes and the owner explicitly approves.

create table public.client_document_categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  name text not null check(length(btrim(name)) between 2 and 80 and name !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now(),
  unique(id,owner_id)
);
create unique index client_document_categories_owner_name_idx on public.client_document_categories(owner_id,lower(name));
alter table public.client_document_categories enable row level security;
revoke all on public.client_document_categories from public,anon,authenticated;
grant select on public.client_document_categories to authenticated;
create policy client_document_categories_owner_read on public.client_document_categories for select to authenticated
  using(owner_id=(select auth.uid()) and (select public.is_admin()) and (select auth.jwt()->>'aal')='aal2');

create table public.client_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  request_id uuid not null,
  category text not null check (category in ('personal_documents','birth_certificates','marriage_certificates','death_certificates','archival_certificates','archival_extracts','apostilles','translations','powers_of_attorney','applications_requests','receipts','official_responses','genealogy','client_photo','custom','other')),
  custom_category_id uuid,
  title text not null check(length(btrim(title)) between 1 and 160),
  description text check(description is null or length(description)<=2000),
  person_to_whom text check(person_to_whom is null or length(person_to_whom)<=200),
  issuing_institution text check(issuing_institution is null or length(issuing_institution)<=200),
  document_number text check(document_number is null or length(document_number)<=120),
  issue_date date,
  received_date date,
  expiration_date date,
  internal_comments text check(internal_comments is null or length(internal_comments)<=2000),
  original_filename text not null check (length(btrim(original_filename)) between 1 and 255
    and position('/' in original_filename)=0 and position(E'\\' in original_filename)=0
    and original_filename !~ '[[:cntrl:]]'),
  content_type text not null check (content_type in ('application/pdf','image/jpeg','image/png')),
  byte_size bigint not null check (byte_size between 1 and 26214400),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text not null unique,
  status text not null default 'uploading' check (status in ('uploading','available','failed','archived')),
  uploaded_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id,client_id,owner_id),
  unique(owner_id,request_id),
  foreign key(custom_category_id,owner_id) references public.client_document_categories(id,owner_id) on delete restrict,
  check((category='custom' and custom_category_id is not null) or (category<>'custom' and custom_category_id is null)),
  check(category<>'client_photo' or content_type in ('image/jpeg','image/png')),
  foreign key (client_id,owner_id) references public.clients(id,owner_id) on delete restrict,
  check ((status='available' and sha256 is not null and uploaded_at is not null and archived_at is null)
      or (status='archived' and sha256 is not null and uploaded_at is not null and archived_at is not null)
      or (status in ('uploading','failed') and uploaded_at is null and archived_at is null)),
  check ((content_type='application/pdf' and lower(original_filename) like '%.pdf')
      or (content_type='image/jpeg' and lower(original_filename) similar to '%.(jpg|jpeg)')
      or (content_type='image/png' and lower(original_filename) like '%.png'))
);
create index client_documents_owner_client_idx on public.client_documents(owner_id,client_id,created_at desc);
create index client_documents_owner_status_idx on public.client_documents(owner_id,status,created_at desc);
alter table public.client_documents enable row level security;
revoke all on public.client_documents from public,anon,authenticated;
grant select on public.client_documents to authenticated;
create policy client_documents_owner_select on public.client_documents for select to authenticated
  using (owner_id=(select auth.uid()) and (select public.is_admin()));
create policy client_documents_aal2 on public.client_documents as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');

create table public.client_document_associations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  document_id uuid not null,
  service_item_id uuid,
  expense_id uuid,
  payment_id uuid,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  removed_by uuid references public.profiles(id) on delete restrict,
  removed_at timestamptz,
  unique(id,client_id,owner_id),
  foreign key(document_id,client_id,owner_id) references public.client_documents(id,client_id,owner_id) on delete restrict,
  foreign key(service_item_id,client_id,owner_id) references public.client_service_items(id,client_id,owner_id) on delete restrict,
  foreign key(expense_id,client_id,owner_id) references public.client_financial_expenses(id,client_id,owner_id) on delete restrict,
  foreign key(payment_id,client_id,owner_id) references public.client_financial_payments(id,client_id,owner_id) on delete restrict,
  check(num_nonnulls(service_item_id,expense_id,payment_id)=1),
  check((removed_at is null and removed_by is null) or (removed_at is not null and removed_by is not null))
);
create unique index client_document_associations_live_service_idx on public.client_document_associations(document_id,service_item_id) where service_item_id is not null and removed_at is null;
create unique index client_document_associations_live_expense_idx on public.client_document_associations(document_id,expense_id) where expense_id is not null and removed_at is null;
create unique index client_document_associations_live_payment_idx on public.client_document_associations(document_id,payment_id) where payment_id is not null and removed_at is null;
create index client_document_associations_owner_client_idx on public.client_document_associations(owner_id,client_id,created_at desc);
alter table public.client_document_associations enable row level security;
revoke all on public.client_document_associations from public,anon,authenticated;
grant select on public.client_document_associations to authenticated;
create policy client_document_associations_owner_read on public.client_document_associations for select to authenticated
  using(owner_id=(select auth.uid()) and (select public.is_admin()));
create policy client_document_associations_aal2 on public.client_document_associations as restrictive for all to authenticated
  using((select auth.jwt()->>'aal')='aal2') with check((select auth.jwt()->>'aal')='aal2');

create table public.client_avatar_links (
  client_id uuid primary key,
  owner_id uuid not null,
  document_id uuid not null,
  updated_at timestamptz not null default now(),
  foreign key(client_id,owner_id) references public.clients(id,owner_id) on delete restrict,
  foreign key(document_id,client_id,owner_id) references public.client_documents(id,client_id,owner_id) on delete restrict
);
alter table public.client_avatar_links enable row level security;
revoke all on public.client_avatar_links from public,anon,authenticated;
grant select on public.client_avatar_links to authenticated;
create policy client_avatar_links_owner_read on public.client_avatar_links for select to authenticated
  using(owner_id=(select auth.uid()) and (select public.is_admin()));
create policy client_avatar_links_aal2 on public.client_avatar_links as restrictive for all to authenticated
  using((select auth.jwt()->>'aal')='aal2') with check((select auth.jwt()->>'aal')='aal2');
create trigger client_documents_touch_updated_at before update on public.client_documents
  for each row execute function public.touch_updated_at();

create function public.capture_client_document_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_row public.client_documents; v_action text:=lower(tg_op); v_metadata jsonb;
begin
  if tg_op='DELETE' then v_row:=old; else v_row:=new; end if;
  v_metadata:=jsonb_build_object('category',v_row.category,'status',v_row.status,'byte_size',v_row.byte_size);
  if tg_op='UPDATE' then
    if old.status=v_row.status and old.category=v_row.category and old.title=v_row.title
       and old.description is not distinct from v_row.description and old.person_to_whom is not distinct from v_row.person_to_whom
       and old.issuing_institution is not distinct from v_row.issuing_institution and old.document_number is not distinct from v_row.document_number
       and old.issue_date is not distinct from v_row.issue_date and old.received_date is not distinct from v_row.received_date
       and old.expiration_date is not distinct from v_row.expiration_date and old.internal_comments is not distinct from v_row.internal_comments then return new; end if;
    v_metadata:=v_metadata||jsonb_build_object('old_status',old.status,'new_status',v_row.status,'metadata_changed',true);
  end if;
  insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
  values(v_row.owner_id,(select auth.uid()),v_action,'client_document',v_row.id,v_metadata);
  if tg_op='DELETE' then return old; else return new; end if;
end $$;

create function public.create_client_document_category(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_owner uuid:=(select auth.uid()); v_id uuid;
begin
  if v_owner is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  if length(btrim(p_name)) not between 2 and 80 or p_name ~ '[[:cntrl:]]' then raise exception 'Invalid category name'; end if;
  select id into v_id from public.client_document_categories where owner_id=v_owner and lower(name)=lower(btrim(p_name));
  if v_id is not null then return v_id; end if;
  insert into public.client_document_categories(owner_id,name) values(v_owner,btrim(p_name)) returning id into v_id;
  return v_id;
end $$;

create function public.update_client_document_metadata(
  p_document_id uuid,p_title text,p_category text,p_description text,p_person_to_whom text,
  p_issuing_institution text,p_document_number text,p_issue_date date,p_received_date date,
  p_expiration_date date,p_internal_comments text,p_custom_category_id uuid default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid:=(select auth.uid()); v_doc public.client_documents;
begin
  if v_owner is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  if length(btrim(p_title)) not between 1 and 160 or p_category not in ('personal_documents','birth_certificates','marriage_certificates','death_certificates','archival_certificates','archival_extracts','apostilles','translations','powers_of_attorney','applications_requests','receipts','official_responses','genealogy','client_photo','custom','other')
    or (p_category='custom' and not exists(select 1 from public.client_document_categories c where c.id=p_custom_category_id and c.owner_id=v_owner))
    or (p_category<>'custom' and p_custom_category_id is not null) then raise exception 'Invalid document metadata'; end if;
  select * into v_doc from public.client_documents d where d.id=p_document_id and d.owner_id=v_owner and d.status in ('available','archived') for update;
  if not found then raise exception 'Document unavailable'; end if;
  if p_category='client_photo' and v_doc.content_type not in ('image/jpeg','image/png') then raise exception 'Client photo must be JPEG or PNG'; end if;
  update public.client_documents set title=btrim(p_title),category=p_category,custom_category_id=p_custom_category_id,
    description=nullif(btrim(p_description),''),person_to_whom=nullif(btrim(p_person_to_whom),''),
    issuing_institution=nullif(btrim(p_issuing_institution),''),document_number=nullif(btrim(p_document_number),''),
    issue_date=p_issue_date,received_date=p_received_date,expiration_date=p_expiration_date,
    internal_comments=nullif(btrim(p_internal_comments),'') where id=v_doc.id;
end $$;
alter function public.capture_client_document_audit() owner to postgres;
revoke all on function public.capture_client_document_audit() from public,anon,authenticated;
create trigger client_documents_audit after insert or update or delete on public.client_documents
  for each row execute function public.capture_client_document_audit();

create function public.reject_client_document_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin raise exception 'Client documents cannot be permanently deleted'; end $$;
alter function public.reject_client_document_delete() owner to postgres;
revoke all on function public.reject_client_document_delete() from public,anon,authenticated;
create trigger client_documents_no_delete before delete on public.client_documents
  for each row execute function public.reject_client_document_delete();

create function public.reserve_client_document(
  p_request_id uuid,p_client_id uuid,p_category text,p_original_filename text,p_content_type text,p_byte_size bigint,
  p_title text,p_custom_category_id uuid default null
) returns table(document_id uuid,storage_path text,document_status text)
language plpgsql security definer set search_path = '' as $$
declare v_id uuid:=gen_random_uuid(); v_owner uuid:=(select auth.uid()); v_path text; v_row public.client_documents;
begin
  if v_owner is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then
    raise exception 'Administrator AAL2 required';
  end if;
  if p_category not in ('personal_documents','birth_certificates','marriage_certificates','death_certificates','archival_certificates','archival_extracts','apostilles','translations','powers_of_attorney','applications_requests','receipts','official_responses','genealogy','client_photo','custom','other')
     or p_content_type not in ('application/pdf','image/jpeg','image/png')
     or p_byte_size not between 1 and 26214400
     or length(btrim(p_original_filename)) not between 1 and 255
     or p_original_filename ~ '[[:cntrl:]]' or position('/' in p_original_filename)>0
     or position(E'\\' in p_original_filename)>0
     or length(btrim(p_title)) not between 1 and 160
     or (p_category='custom' and not exists(select 1 from public.client_document_categories c where c.id=p_custom_category_id and c.owner_id=(select auth.uid())))
     or (p_category<>'custom' and p_custom_category_id is not null)
     or (p_content_type='application/pdf' and lower(p_original_filename) not like '%.pdf')
     or (p_content_type='image/jpeg' and lower(p_original_filename) not similar to '%.(jpg|jpeg)')
     or (p_content_type='image/png' and lower(p_original_filename) not like '%.png') then raise exception 'Invalid document metadata'; end if;
  if not exists(select 1 from public.clients c where c.id=p_client_id and c.owner_id=v_owner and c.status<>'archived') then
    raise exception 'Client unavailable';
  end if;
  if p_request_id is null then raise exception 'Upload request identifier required'; end if;
  select * into v_row from public.client_documents d where d.owner_id=v_owner and d.request_id=p_request_id for update;
  if found then
    if v_row.client_id<>p_client_id or v_row.category<>p_category or v_row.original_filename<>btrim(p_original_filename) or v_row.title<>btrim(p_title)
       or v_row.content_type<>p_content_type or v_row.byte_size<>p_byte_size then
      raise exception 'Upload request does not match its reservation';
    end if;
    if v_row.status='available' or v_row.status='archived' then
      return query select v_row.id,v_row.storage_path,v_row.status; return;
    end if;
    if v_row.status='failed' and v_row.created_at<now()-interval '24 hours' then
      raise exception 'Upload reservation expired';
    end if;
    update public.client_documents d set status='uploading' where d.id=v_row.id;
    return query select v_row.id,v_row.storage_path,'uploading'::text; return;
  end if;
  v_path:=v_owner::text||'/'||v_id::text||'/content';
  insert into public.client_documents(owner_id,client_id,request_id,category,custom_category_id,title,original_filename,content_type,byte_size,storage_path)
  values(v_owner,p_client_id,p_request_id,p_category,p_custom_category_id,btrim(p_title),btrim(p_original_filename),p_content_type,p_byte_size,v_path)
  on conflict(owner_id,request_id) do nothing;
  select * into v_row from public.client_documents d where d.owner_id=v_owner and d.request_id=p_request_id for update;
  if v_row.client_id<>p_client_id or v_row.category<>p_category or v_row.original_filename<>btrim(p_original_filename) or v_row.title<>btrim(p_title)
     or v_row.content_type<>p_content_type or v_row.byte_size<>p_byte_size then
    raise exception 'Upload request does not match its reservation';
  end if;
  return query select v_row.id,v_row.storage_path,v_row.status;
end $$;

create function public.finalize_client_document(p_document_id uuid,p_sha256 text,p_actor_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row public.client_documents; v_object storage.objects;
begin
  if coalesce(auth.role(),'')<>'service_role' or p_actor_id is null
     or not exists(select 1 from public.profiles p where p.id=p_actor_id and p.is_admin) then
    raise exception 'Trusted document validator required';
  end if;
  perform set_config('request.jwt.claim.sub',p_actor_id::text,true);
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'Invalid document checksum'; end if;
  select * into v_row from public.client_documents d where d.id=p_document_id and d.owner_id=(select auth.uid()) for update;
  if not found then raise exception 'Document upload is unavailable'; end if;
  if v_row.storage_path<>(v_row.owner_id::text||'/'||v_row.id::text||'/content')
     or not exists(select 1 from public.clients c where c.id=v_row.client_id and c.owner_id=v_row.owner_id) then
    raise exception 'Document association is invalid';
  end if;
  select * into v_object from storage.objects o
    where o.bucket_id='archiveflow-private-documents' and o.name=v_row.storage_path for share;
  if not found or v_object.owner_id::text<>v_row.owner_id::text then raise exception 'Uploaded object is unavailable'; end if;
  if coalesce(v_object.metadata->>'size','') !~ '^[0-9]{1,8}$' then raise exception 'Uploaded object size metadata is invalid'; end if;
  if (v_object.metadata->>'size')::bigint<>v_row.byte_size
     or v_object.metadata->>'mimetype' is distinct from v_row.content_type then
    raise exception 'Uploaded object metadata does not match reservation';
  end if;
  if v_row.status='available' then
    if v_row.sha256=p_sha256 then return; end if;
    raise exception 'Finalized document checksum does not match';
  end if;
  if v_row.status<>'uploading' then raise exception 'Document state cannot be finalized'; end if;
  update public.client_documents set sha256=p_sha256,status='available',uploaded_at=now()
    where id=v_row.id and owner_id=v_row.owner_id and status='uploading';
  if not found then raise exception 'Document upload is unavailable'; end if;
end $$;

create function public.fail_client_document_upload(p_document_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  update public.client_documents set status='failed' where id=p_document_id and owner_id=(select auth.uid()) and status='uploading';
  if not found then raise exception 'Document upload is unavailable'; end if;
end $$;

-- Stale reservations are marked failed before an owner may remove their object
-- through the supported Storage API. Accepted and archived files never qualify.
create function public.expire_stale_client_document_upload(p_document_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  if exists(select 1 from public.client_documents where id=p_document_id and owner_id=(select auth.uid())
      and status='failed' and created_at<now()-interval '24 hours') then return; end if;
  update public.client_documents set status='failed'
    where id=p_document_id and owner_id=(select auth.uid()) and status='uploading'
      and updated_at<now()-interval '24 hours';
  if not found then raise exception 'Upload is not stale or unavailable'; end if;
end $$;

create function public.audit_client_document_cleanup(p_document_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid:=(select auth.uid()); v_row public.client_documents;
begin
  if v_owner is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  select * into v_row from public.client_documents d where d.id=p_document_id and d.owner_id=v_owner for update;
  if not found or v_row.status<>'failed' or v_row.created_at>=now()-interval '24 hours'
     or v_row.updated_at>=now()-interval '1 hour' then raise exception 'Upload cleanup is unavailable'; end if;
  insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
  values(v_owner,v_owner,'incomplete_upload_cleanup_requested','client_document',p_document_id,jsonb_build_object('status','failed'));
end $$;

create function public.record_client_document_cleanup_completed(p_document_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid:=(select auth.uid()); v_row public.client_documents;
begin
  if v_owner is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  select * into v_row from public.client_documents d where d.id=p_document_id and d.owner_id=v_owner for update;
  if not found or v_row.status<>'failed' or v_row.created_at>=now()-interval '24 hours'
     or v_row.updated_at>=now()-interval '1 hour'
     or exists(select 1 from storage.objects o where o.bucket_id='archiveflow-private-documents' and o.name=v_row.storage_path) then
    raise exception 'Upload cleanup has not completed';
  end if;
  if not exists(select 1 from public.audit_events a where a.owner_id=v_owner and a.target_type='client_document'
      and a.target_id=p_document_id and a.action='incomplete_upload_cleanup_completed') then
    insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
    values(v_owner,v_owner,'incomplete_upload_cleanup_completed','client_document',p_document_id,jsonb_build_object('status','failed','object_removed',true));
  end if;
end $$;

create function public.archive_client_document(p_document_id uuid,p_archive boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  if p_archive then
    update public.client_documents set status='archived',archived_at=now()
      where id=p_document_id and owner_id=(select auth.uid()) and status='available';
  else
    update public.client_documents d set status='available',archived_at=null
      where d.id=p_document_id and d.owner_id=(select auth.uid()) and d.status='archived'
        and exists(select 1 from public.clients c where c.id=d.client_id and c.owner_id=d.owner_id and c.status<>'archived');
  end if;
  if not found then raise exception 'Document is unavailable'; end if;
end $$;

create function public.authorize_client_document_download(p_document_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_path text; v_owner uuid:=(select auth.uid());
begin
  if v_owner is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  select d.storage_path into v_path from public.client_documents d where d.id=p_document_id and d.owner_id=v_owner and d.status='available';
  if v_path is null then raise exception 'Document is unavailable'; end if;
  insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
  values(v_owner,v_owner,'download_authorized','client_document',p_document_id,jsonb_build_object('action','signed_url_requested'));
  return v_path;
end $$;

create function public.set_client_avatar(p_client_id uuid,p_document_id uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid:=(select auth.uid()); v_previous uuid;
begin
  if v_owner is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  if not exists(select 1 from public.clients c where c.id=p_client_id and c.owner_id=v_owner and c.status<>'archived') then raise exception 'Client unavailable'; end if;
  select document_id into v_previous from public.client_avatar_links where client_id=p_client_id and owner_id=v_owner for update;
  if p_document_id is null then
    delete from public.client_avatar_links where client_id=p_client_id and owner_id=v_owner;
  else
    if not exists(select 1 from public.client_documents d where d.id=p_document_id and d.client_id=p_client_id and d.owner_id=v_owner and d.category='client_photo' and d.content_type in ('image/jpeg','image/png') and d.status='available') then raise exception 'Validated client photograph required'; end if;
    insert into public.client_avatar_links(client_id,owner_id,document_id) values(p_client_id,v_owner,p_document_id)
      on conflict(client_id) do update set document_id=excluded.document_id,updated_at=now() where client_avatar_links.owner_id=v_owner;
  end if;
  insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
  values(v_owner,v_owner,case when p_document_id is null then 'client_avatar_removed' else 'client_avatar_assigned' end,'client',p_client_id,jsonb_build_object('changed',v_previous is distinct from p_document_id));
end $$;

create function public.set_client_document_association(p_document_id uuid,p_target_type text,p_target_id uuid,p_attached boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid:=(select auth.uid()); v_client uuid; v_exists boolean:=false;
begin
  if v_owner is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  select d.client_id into v_client from public.client_documents d where d.id=p_document_id and d.owner_id=v_owner and d.status='available' for update;
  if v_client is null then raise exception 'Validated document unavailable'; end if;
  if p_target_type='service' then select exists(select 1 from public.client_service_items s where s.id=p_target_id and s.client_id=v_client and s.owner_id=v_owner) into v_exists;
  elsif p_target_type='expense' then select exists(select 1 from public.client_financial_expenses e where e.id=p_target_id and e.client_id=v_client and e.owner_id=v_owner) into v_exists;
  elsif p_target_type='payment' then select exists(select 1 from public.client_financial_payments p where p.id=p_target_id and p.client_id=v_client and p.owner_id=v_owner) into v_exists;
  else raise exception 'Unsupported association type'; end if;
  if not v_exists then raise exception 'Association target belongs to another client or owner'; end if;
  if p_attached then
    insert into public.client_document_associations(owner_id,client_id,document_id,service_item_id,expense_id,payment_id,created_by)
      values(v_owner,v_client,p_document_id,case when p_target_type='service' then p_target_id end,case when p_target_type='expense' then p_target_id end,case when p_target_type='payment' then p_target_id end,v_owner)
      on conflict do nothing;
  else
    update public.client_document_associations set removed_at=now(),removed_by=v_owner where document_id=p_document_id and client_id=v_client and owner_id=v_owner and removed_at is null
      and ((p_target_type='service' and service_item_id=p_target_id) or (p_target_type='expense' and expense_id=p_target_id) or (p_target_type='payment' and payment_id=p_target_id));
  end if;
  insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
  values(v_owner,v_owner,case when p_attached then 'client_document_associated' else 'client_document_association_removed' end,'client_document',p_document_id,jsonb_build_object('target_type',p_target_type));
end $$;

alter function public.reserve_client_document(uuid,uuid,text,text,text,bigint,text,uuid) owner to postgres;
alter function public.finalize_client_document(uuid,text,uuid) owner to postgres;
alter function public.create_client_document_category(text) owner to postgres;
alter function public.update_client_document_metadata(uuid,text,text,text,text,text,text,date,date,date,text,uuid) owner to postgres;
alter function public.fail_client_document_upload(uuid) owner to postgres;
alter function public.expire_stale_client_document_upload(uuid) owner to postgres;
alter function public.audit_client_document_cleanup(uuid) owner to postgres;
alter function public.record_client_document_cleanup_completed(uuid) owner to postgres;
alter function public.archive_client_document(uuid,boolean) owner to postgres;
alter function public.authorize_client_document_download(uuid) owner to postgres;
alter function public.set_client_avatar(uuid,uuid) owner to postgres;
alter function public.set_client_document_association(uuid,text,uuid,boolean) owner to postgres;
revoke all on function public.reserve_client_document(uuid,uuid,text,text,text,bigint,text,uuid) from public,anon;
revoke all on function public.finalize_client_document(uuid,text,uuid) from public,anon,authenticated;
revoke all on function public.create_client_document_category(text) from public,anon;
revoke all on function public.update_client_document_metadata(uuid,text,text,text,text,text,text,date,date,date,text,uuid) from public,anon;
revoke all on function public.fail_client_document_upload(uuid) from public,anon;
revoke all on function public.expire_stale_client_document_upload(uuid) from public,anon;
revoke all on function public.audit_client_document_cleanup(uuid) from public,anon;
revoke all on function public.record_client_document_cleanup_completed(uuid) from public,anon;
revoke all on function public.archive_client_document(uuid,boolean) from public,anon;
revoke all on function public.authorize_client_document_download(uuid) from public,anon;
revoke all on function public.set_client_avatar(uuid,uuid) from public,anon;
revoke all on function public.set_client_document_association(uuid,text,uuid,boolean) from public,anon;
grant execute on function public.reserve_client_document(uuid,uuid,text,text,text,bigint,text,uuid) to authenticated;
grant execute on function public.finalize_client_document(uuid,text,uuid) to service_role;
grant execute on function public.create_client_document_category(text) to authenticated;
grant execute on function public.update_client_document_metadata(uuid,text,text,text,text,text,text,date,date,date,text,uuid) to authenticated;
grant execute on function public.fail_client_document_upload(uuid) to authenticated;
grant execute on function public.expire_stale_client_document_upload(uuid) to authenticated;
grant execute on function public.audit_client_document_cleanup(uuid) to authenticated;
grant execute on function public.record_client_document_cleanup_completed(uuid) to authenticated;
grant execute on function public.archive_client_document(uuid,boolean) to authenticated;
grant execute on function public.authorize_client_document_download(uuid) to authenticated;
grant execute on function public.set_client_avatar(uuid,uuid) to authenticated;
grant execute on function public.set_client_document_association(uuid,text,uuid,boolean) to authenticated;

-- A collision fails the migration rather than changing an existing bucket.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('archiveflow-private-documents','archiveflow-private-documents',false,26214400,array['application/pdf','image/jpeg','image/png']);
create policy archiveflow_document_upload on storage.objects for insert to authenticated
  with check (bucket_id='archiveflow-private-documents' and (select auth.jwt()->>'aal')='aal2'
    and (select public.is_admin()) and exists(select 1 from public.client_documents d
      where d.storage_path=name and d.owner_id=(select auth.uid()) and d.status='uploading'));
create policy archiveflow_document_download on storage.objects for select to authenticated
  using (bucket_id='archiveflow-private-documents' and (select auth.jwt()->>'aal')='aal2'
    and (select public.is_admin()) and exists(select 1 from public.client_documents d
      where d.storage_path=name and d.owner_id=(select auth.uid()) and d.status='available'));
create policy archiveflow_document_failed_cleanup on storage.objects for delete to authenticated
  using (bucket_id='archiveflow-private-documents' and (select auth.jwt()->>'aal')='aal2'
    and (select public.is_admin()) and exists(select 1 from public.client_documents d
      where d.storage_path=name and d.owner_id=(select auth.uid()) and d.status='failed'
        and d.created_at<now()-interval '24 hours' and d.updated_at<now()-interval '1 hour'));

comment on table public.client_documents is 'Private client document metadata; original names are excluded from audit metadata.';
comment on column public.client_documents.storage_path is 'Opaque private object key; never a public URL.';
