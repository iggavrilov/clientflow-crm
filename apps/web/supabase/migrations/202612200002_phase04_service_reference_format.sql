-- Phase 04.1 correction: root children use the requested N.1, N.2 form.
-- Existing N.0.1 references remain valid and unchanged.
create or replace function public.validate_service_item_parent()
returns trigger language plpgsql set search_path = '' as $$
declare v_cycle boolean; v_parent_ref text; v_legacy_child boolean; v_numbered_child boolean;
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
  if v_parent_ref is null then raise exception 'parent service item is unavailable' using errcode = '23514'; end if;
  if pg_catalog.cardinality(pg_catalog.string_to_array(v_parent_ref,'.'))=2
     and pg_catalog.split_part(v_parent_ref,'.',2)='0' then
    v_legacy_child := pg_catalog.left(new.item_reference,pg_catalog.length(v_parent_ref)+1)=v_parent_ref||'.';
    v_numbered_child := pg_catalog.cardinality(pg_catalog.string_to_array(new.item_reference,'.'))=2
      and pg_catalog.split_part(new.item_reference,'.',1)=pg_catalog.split_part(v_parent_ref,'.',1)
      and pg_catalog.split_part(new.item_reference,'.',2)::integer>0;
    if not v_legacy_child and not v_numbered_child then
      raise exception 'child reference must extend its parent reference' using errcode = '23514';
    end if;
  elsif pg_catalog.left(new.item_reference,pg_catalog.length(v_parent_ref)+1) <> v_parent_ref||'.' then
    raise exception 'child reference must extend its parent reference' using errcode = '23514';
  end if;
  return new;
end;
$$;
alter function public.validate_service_item_parent() owner to postgres;
revoke all on function public.validate_service_item_parent() from public, anon, authenticated;

create or replace function public.create_client_service_item(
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
    if v_depth=2 and pg_catalog.split_part(v_parent_ref,'.',2)='0' then
      select coalesce(max(pg_catalog.split_part(i.item_reference,'.',2)::integer),0)+1 into v_next
      from public.client_service_items i
      where i.client_id=p_client_id and i.owner_id=v_owner
        and pg_catalog.cardinality(pg_catalog.string_to_array(i.item_reference,'.'))=2
        and pg_catalog.split_part(i.item_reference,'.',1)=pg_catalog.split_part(v_parent_ref,'.',1)
        and pg_catalog.split_part(i.item_reference,'.',2)::integer>0;
      v_ref := pg_catalog.split_part(v_parent_ref,'.',1) || '.' || v_next::text;
    else
      select coalesce(max(pg_catalog.split_part(i.item_reference,'.',v_depth+1)::integer),0)+1 into v_next
      from public.client_service_items i
      where i.client_id=p_client_id and i.owner_id=v_owner
        and pg_catalog.left(i.item_reference,pg_catalog.length(v_parent_ref)+1)=v_parent_ref||'.'
        and pg_catalog.cardinality(pg_catalog.string_to_array(i.item_reference,'.'))=v_depth+1;
      v_ref := v_parent_ref || '.' || v_next::text;
    end if;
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
