-- Phase 06: private client documents. This migration is prepared locally only.
-- Apply only after checking storage bucket/policy conflicts and obtaining the
-- required development database approval.

create table public.client_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  category text not null check (category in ('identity','civil_record','correspondence','payment_evidence','other')),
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
create trigger client_documents_touch_updated_at before update on public.client_documents
  for each row execute function public.touch_updated_at();

create function public.capture_client_document_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_row public.client_documents; v_action text:=lower(tg_op); v_metadata jsonb;
begin
  if tg_op='DELETE' then v_row:=old; else v_row:=new; end if;
  v_metadata:=jsonb_build_object('category',v_row.category,'status',v_row.status,'byte_size',v_row.byte_size);
  if tg_op='UPDATE' then
    if old.status=v_row.status then return new; end if;
    v_metadata:=v_metadata||jsonb_build_object('old_status',old.status,'new_status',v_row.status);
  end if;
  insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
  values(v_row.owner_id,(select auth.uid()),v_action,'client_document',v_row.id,v_metadata);
  if tg_op='DELETE' then return old; else return new; end if;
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
  p_client_id uuid,p_category text,p_original_filename text,p_content_type text,p_byte_size bigint
) returns table(document_id uuid,storage_path text)
language plpgsql security definer set search_path = '' as $$
declare v_id uuid:=gen_random_uuid(); v_owner uuid:=(select auth.uid()); v_path text;
begin
  if v_owner is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then
    raise exception 'Administrator AAL2 required';
  end if;
  if p_category not in ('identity','civil_record','correspondence','payment_evidence','other')
     or p_content_type not in ('application/pdf','image/jpeg','image/png')
     or p_byte_size not between 1 and 26214400
     or length(btrim(p_original_filename)) not between 1 and 255
     or p_original_filename ~ '[[:cntrl:]]' or position('/' in p_original_filename)>0
     or position(E'\\' in p_original_filename)>0
     or (p_content_type='application/pdf' and lower(p_original_filename) not like '%.pdf')
     or (p_content_type='image/jpeg' and lower(p_original_filename) not similar to '%.(jpg|jpeg)')
     or (p_content_type='image/png' and lower(p_original_filename) not like '%.png') then raise exception 'Invalid document metadata'; end if;
  if not exists(select 1 from public.clients c where c.id=p_client_id and c.owner_id=v_owner and c.status<>'archived') then
    raise exception 'Client unavailable';
  end if;
  v_path:=v_owner::text||'/'||v_id::text||'/content';
  insert into public.client_documents(owner_id,client_id,category,original_filename,content_type,byte_size,storage_path)
  values(v_owner,p_client_id,p_category,btrim(p_original_filename),p_content_type,p_byte_size,v_path);
  return query select v_id,v_path;
end $$;

create function public.finalize_client_document(p_document_id uuid,p_sha256 text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  if p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'Invalid document checksum'; end if;
  if not exists(select 1 from public.client_documents d join storage.objects o on o.name=d.storage_path
      where d.id=p_document_id and d.owner_id=(select auth.uid()) and d.status='uploading'
        and o.bucket_id='archiveflow-private-documents') then raise exception 'Uploaded object is unavailable'; end if;
  update public.client_documents set sha256=p_sha256,status='available',uploaded_at=now()
    where id=p_document_id and owner_id=(select auth.uid()) and status='uploading';
  if not found then raise exception 'Document upload is unavailable'; end if;
end $$;

create function public.fail_client_document_upload(p_document_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  update public.client_documents set status='failed' where id=p_document_id and owner_id=(select auth.uid()) and status='uploading';
  if not found then raise exception 'Document upload is unavailable'; end if;
end $$;

create function public.archive_client_document(p_document_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (select public.is_admin()) or (select auth.jwt()->>'aal')<>'aal2' then raise exception 'Administrator AAL2 required'; end if;
  update public.client_documents set status='archived',archived_at=now()
    where id=p_document_id and owner_id=(select auth.uid()) and status='available';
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

alter function public.reserve_client_document(uuid,text,text,text,bigint) owner to postgres;
alter function public.finalize_client_document(uuid,text) owner to postgres;
alter function public.fail_client_document_upload(uuid) owner to postgres;
alter function public.archive_client_document(uuid) owner to postgres;
alter function public.authorize_client_document_download(uuid) owner to postgres;
revoke all on function public.reserve_client_document(uuid,text,text,text,bigint) from public,anon;
revoke all on function public.finalize_client_document(uuid,text) from public,anon;
revoke all on function public.fail_client_document_upload(uuid) from public,anon;
revoke all on function public.archive_client_document(uuid) from public,anon;
revoke all on function public.authorize_client_document_download(uuid) from public,anon;
grant execute on function public.reserve_client_document(uuid,text,text,text,bigint) to authenticated;
grant execute on function public.finalize_client_document(uuid,text) to authenticated;
grant execute on function public.fail_client_document_upload(uuid) to authenticated;
grant execute on function public.archive_client_document(uuid) to authenticated;
grant execute on function public.authorize_client_document_download(uuid) to authenticated;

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

comment on table public.client_documents is 'Private client document metadata; original names are excluded from audit metadata.';
comment on column public.client_documents.storage_path is 'Opaque private object key; never a public URL.';
