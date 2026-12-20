-- Phase 06.1 correction: bind each new opaque Storage path to the document row ID.
-- This migration is prepared locally and requires separate owner approval.

-- Reservations created by 005 used a generated path UUID but let the table
-- generate a different document ID. Quarantine those incomplete rows without
-- deleting metadata or objects; normal stale-upload cleanup remains available.
update public.client_documents
set status='failed'
where status='uploading'
  and storage_path is distinct from (owner_id::text||'/'||id::text||'/content');

create or replace function public.reserve_client_document(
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
    if v_row.storage_path is distinct from (v_row.owner_id::text||'/'||v_row.id::text||'/content') then
      raise exception 'Existing upload reservation path does not match its document';
    end if;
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
  insert into public.client_documents(id,owner_id,client_id,request_id,category,custom_category_id,title,original_filename,content_type,byte_size,storage_path)
  values(v_id,v_owner,p_client_id,p_request_id,p_category,p_custom_category_id,btrim(p_title),btrim(p_original_filename),p_content_type,p_byte_size,v_path)
  on conflict(owner_id,request_id) do nothing;
  select * into v_row from public.client_documents d where d.owner_id=v_owner and d.request_id=p_request_id for update;
  if v_row.client_id<>p_client_id or v_row.category<>p_category or v_row.original_filename<>btrim(p_original_filename) or v_row.title<>btrim(p_title)
     or v_row.content_type<>p_content_type or v_row.byte_size<>p_byte_size then
    raise exception 'Upload request does not match its reservation';
  end if;
  if v_row.storage_path<>(v_row.owner_id::text||'/'||v_row.id::text||'/content') then
    raise exception 'Upload reservation path does not match its document';
  end if;
  return query select v_row.id,v_row.storage_path,v_row.status;
end $$;

alter function public.reserve_client_document(uuid,uuid,text,text,text,bigint,text,uuid) owner to postgres;
revoke all on function public.reserve_client_document(uuid,uuid,text,text,text,bigint,text,uuid) from public,anon;
grant execute on function public.reserve_client_document(uuid,uuid,text,text,text,bigint,text,uuid) to authenticated;
