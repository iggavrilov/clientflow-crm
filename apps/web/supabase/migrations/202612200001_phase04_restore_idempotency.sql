-- Phase 04.1 correction: restoring a client must preserve its existing stage
-- snapshots rather than attempting to insert duplicate rows.
create or replace function public.initialize_client_case_stages()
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
  order by d.sort_order
  on conflict (client_id, workflow_key, stage_key) do nothing;
  return new;
end;
$$;
alter function public.initialize_client_case_stages() owner to postgres;
revoke all on function public.initialize_client_case_stages() from public, anon, authenticated;
