-- Phase 05.1: service workflow status and research outcome are distinct.
-- Additive only. Do not apply until this migration receives separate approval.
begin;

alter table public.client_service_items
  add column financial_outcome text not null default 'pending'
    check (financial_outcome in ('pending','successful','partial','no_document_found','official_negative_response','cancelled_or_discontinued')),
  add column partial_agreed_amount numeric(18,2),
  add constraint client_service_partial_amount_check check (
    (financial_outcome='partial' and partial_agreed_amount is not null and partial_agreed_amount>0
      and agreed_fee_amount is not null and partial_agreed_amount<=agreed_fee_amount)
    or (financial_outcome<>'partial' and partial_agreed_amount is null)
  );

create table public.client_service_outcome_history (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  service_item_id uuid not null,
  previous_outcome text not null check (previous_outcome in ('pending','successful','partial','no_document_found','official_negative_response','cancelled_or_discontinued')),
  new_outcome text not null check (new_outcome in ('pending','successful','partial','no_document_found','official_negative_response','cancelled_or_discontinued')),
  reason text not null check (length(btrim(reason)) between 3 and 500),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (client_id,owner_id) references public.clients(id,owner_id) on delete restrict,
  foreign key (service_item_id,client_id,owner_id) references public.client_service_items(id,client_id,owner_id) on delete restrict
);
create index client_service_outcome_history_owner_client_idx
  on public.client_service_outcome_history(owner_id,client_id,created_at desc);
create index client_service_outcome_history_service_idx
  on public.client_service_outcome_history(service_item_id,created_at desc);

-- Stop without changing anything when a legacy success-conditioned receivable
-- already has allocations. The owner must reconcile it before this gate moves it
-- back to future pending an explicit result.
do $$
begin
  if exists (
    select 1 from public.client_financial_obligations o
    where o.kind='service_fee' and o.payment_condition='after_success' and o.status='due'
      and exists (select 1 from public.client_financial_payment_allocations a where a.obligation_id=o.id and a.amount>0)
  ) then
    raise exception 'cannot add service outcome gate while success-conditioned fees have allocations; reconcile these obligations first';
  end if;
end;
$$;

-- Existing workflow status is not evidence of a successful research result.
-- Preserve the prior status transition in history and return unallocated fees to
-- a conditional state until an owner records an outcome.
insert into public.client_financial_obligation_events(owner_id,client_id,obligation_id,old_status,new_status,reason)
select o.owner_id,o.client_id,o.id,o.status,'future','Service outcome requires explicit confirmation'
from public.client_financial_obligations o
where o.kind='service_fee' and o.payment_condition='after_success' and o.status='due';
update public.client_financial_obligations o set status='future',updated_at=clock_timestamp()
where o.kind='service_fee' and o.payment_condition='after_success' and o.status='due';

create or replace function public.set_service_financial_terms(
  p_service_item_id uuid,p_amount numeric,p_currency text,p_condition text,p_due_on date default null,
  p_details text default null,p_reason text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_owner uuid := (select auth.uid());
  v_client uuid;
  v_status text;
  v_id uuid;
  v_old numeric;
  v_existing_currency text;
  v_service_outcome text;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_amount::text in ('NaN','Infinity','-Infinity') or scale(p_amount)>2 or p_amount<0
     or p_currency not in ('MDL','EUR','USD','RUB','RON')
     or p_condition not in ('free','advance','after_success','specified_date','custom') then
    raise exception 'invalid service financial terms' using errcode='22023';
  end if;
  if (p_condition='free' and p_amount<>0) or (p_condition<>'free' and p_amount=0) then
    raise exception 'free services must have zero fee and paid services must have a positive fee' using errcode='22023';
  end if;
  if p_condition='specified_date' and p_due_on is null then raise exception 'a due date is required' using errcode='22023'; end if;
  select s.client_id,s.agreed_fee_amount,s.financial_outcome into v_client,v_old,v_service_outcome
  from public.client_service_items s where s.id=p_service_item_id and s.owner_id=v_owner for update;
  if v_client is null then raise exception 'service item is unavailable' using errcode='42501'; end if;
  v_status := case
    when p_condition='after_success' and v_service_outcome in ('no_document_found','official_negative_response','cancelled_or_discontinued') then 'cancelled'
    when p_amount=0 or p_condition='advance' or (p_condition='specified_date' and p_due_on<=current_date) then 'due'
    when p_condition='after_success' and v_service_outcome='successful' then 'due'
    else 'future' end;
  select o.id,o.currency into v_id,v_existing_currency from public.client_financial_obligations o
    where o.service_item_id=p_service_item_id and o.kind='service_fee' for update;
  update public.client_service_items set agreed_fee_amount=p_amount,fee_currency=p_currency,payment_condition=p_condition,
    payment_condition_details=nullif(btrim(p_details),''),fee_due_on=p_due_on where id=p_service_item_id and owner_id=v_owner;
  if v_id is null then
    insert into public.client_financial_obligations(owner_id,client_id,service_item_id,kind,description,amount,currency,payment_condition,status,due_on)
    select v_owner,v_client,p_service_item_id,'service_fee',s.title,p_amount,p_currency,p_condition,v_status,p_due_on
    from public.client_service_items s where s.id=p_service_item_id returning id into v_id;
  else
    if p_reason is null or length(btrim(p_reason))<3 then raise exception 'a reason is required to change an agreed fee' using errcode='22023'; end if;
    if v_status='future' and exists(select 1 from public.client_financial_payment_allocations a where a.obligation_id=v_id and a.amount>0) then
      raise exception 'release allocations before changing the fee to a future condition' using errcode='23514';
    end if;
    if p_currency<>v_existing_currency and exists(select 1 from public.client_financial_payment_allocations a where a.obligation_id=v_id and a.amount>0) then
      raise exception 'release allocations before changing service fee currency' using errcode='23514';
    end if;
    if p_amount<>v_old then
      if p_amount+coalesce((select sum(a.amount_delta) from public.client_financial_obligation_adjustments a where a.obligation_id=v_id),0)
         < coalesce((select sum(a.amount) from public.client_financial_payment_allocations a where a.obligation_id=v_id),0) then
        raise exception 'fee cannot be reduced below allocated payments' using errcode='23514';
      end if;
      insert into public.client_financial_obligation_adjustments(owner_id,client_id,obligation_id,amount_delta,reason)
      values(v_owner,v_client,v_id,p_amount-v_old,btrim(p_reason));
    end if;
    update public.client_financial_obligations set currency=p_currency,payment_condition=p_condition,due_on=p_due_on,status=v_status,updated_at=clock_timestamp()
    where id=v_id;
  end if;
  return v_id;
end; $$;

create or replace function public.set_client_financial_obligation_status(p_obligation_id uuid,p_status text,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid()); v_ob public.client_financial_obligations%rowtype; v_allocated numeric;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_status not in ('future','due','cancelled') or p_reason is null or length(btrim(p_reason))<3 then raise exception 'valid status and reason are required' using errcode='22023'; end if;
  select * into v_ob from public.client_financial_obligations where id=p_obligation_id and owner_id=v_owner for update;
  if not found then raise exception 'obligation is unavailable' using errcode='42501'; end if;
  if p_status='due' and v_ob.kind='service_fee' and v_ob.payment_condition='after_success'
     and not exists(select 1 from public.client_service_items s where s.id=v_ob.service_item_id and s.financial_outcome in ('successful','partial') and s.owner_id=v_owner) then
    raise exception 'success-conditioned fees require a successful or explicitly reviewed partial result' using errcode='23514';
  end if;
  select coalesce(sum(amount),0) into v_allocated from public.client_financial_payment_allocations where obligation_id=v_ob.id;
  if p_status in ('cancelled','future') and v_allocated>0 then raise exception 'release allocations before changing the obligation from due' using errcode='23514'; end if;
  if v_ob.status<>p_status then
    insert into public.client_financial_obligation_events(owner_id,client_id,obligation_id,old_status,new_status,reason)
    values(v_owner,v_ob.client_id,v_ob.id,v_ob.status,p_status,btrim(p_reason));
    update public.client_financial_obligations set status=p_status,updated_at=clock_timestamp() where id=v_ob.id;
  end if;
end; $$;

create function public.set_client_service_financial_outcome(p_service_item_id uuid,p_outcome text,p_reason text,p_partial_amount numeric)
returns void language plpgsql security definer set search_path='' as $$
declare
  v_owner uuid := (select auth.uid());
  v_service public.client_service_items%rowtype;
  v_ob public.client_financial_obligations%rowtype;
  v_allocated numeric;
  v_effective numeric;
  v_target_status text;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_outcome not in ('pending','successful','partial','no_document_found','official_negative_response','cancelled_or_discontinued')
     or p_reason is null or length(btrim(p_reason)) not between 3 and 500 then
    raise exception 'valid outcome and reason are required' using errcode='22023';
  end if;
  select * into v_service from public.client_service_items where id=p_service_item_id and owner_id=v_owner for update;
  if not found then raise exception 'service item is unavailable' using errcode='42501'; end if;
  if p_outcome='successful' and v_service.status<>'completed' then
    raise exception 'a successful result can be confirmed only after workflow completion' using errcode='23514';
  end if;
  if (p_outcome='partial' and (p_partial_amount is null or p_partial_amount::text in ('NaN','Infinity','-Infinity') or p_partial_amount<=0 or scale(p_partial_amount)>2
      or v_service.agreed_fee_amount is null or p_partial_amount>v_service.agreed_fee_amount))
     or (p_outcome<>'partial' and p_partial_amount is not null) then
    raise exception 'partial outcomes require an agreed amount not exceeding the service fee' using errcode='22023';
  end if;
  if v_service.financial_outcome=p_outcome
     and v_service.partial_agreed_amount is not distinct from p_partial_amount then return; end if;
  select * into v_ob from public.client_financial_obligations where service_item_id=p_service_item_id and kind='service_fee' for update;
  if found then
    if p_outcome='successful' and v_service.agreed_fee_amount is null then
      raise exception 'a service fee must be set before recording success for a success-conditioned obligation' using errcode='23514';
    end if;
    select coalesce(sum(amount),0) into v_allocated from public.client_financial_payment_allocations where obligation_id=v_ob.id;
    if v_allocated>0 and p_outcome<>'successful' then
      raise exception 'release service-fee allocations before changing away from a successful result' using errcode='23514';
    end if;
    if p_outcome='successful' then
      select v_ob.amount+coalesce(sum(a.amount_delta),0) into v_effective
        from public.client_financial_obligation_adjustments a where a.obligation_id=v_ob.id;
      if v_service.agreed_fee_amount<v_allocated then raise exception 'confirmed fee cannot be lower than allocated payments' using errcode='23514'; end if;
      if v_service.agreed_fee_amount<>v_effective then
        insert into public.client_financial_obligation_adjustments(owner_id,client_id,obligation_id,amount_delta,reason)
        values(v_owner,v_service.client_id,v_ob.id,v_service.agreed_fee_amount-v_effective,'Successful service outcome: '||btrim(p_reason));
      end if;
    end if;
  end if;
  update public.client_service_items set financial_outcome=p_outcome,
    partial_agreed_amount=case when p_outcome='partial' then p_partial_amount else null end
    where id=p_service_item_id and owner_id=v_owner;
  insert into public.client_service_outcome_history(owner_id,client_id,service_item_id,previous_outcome,new_outcome,reason,actor_id)
  values(v_owner,v_service.client_id,p_service_item_id,v_service.financial_outcome,p_outcome,btrim(p_reason),v_owner);
  if v_ob.id is not null and v_ob.kind='service_fee' and v_ob.payment_condition='after_success' then
    if p_outcome='successful' then v_target_status:='due';
    elsif p_outcome in ('pending','partial') then v_target_status:='future';
    else v_target_status:='cancelled'; end if;
    if p_outcome='partial' then
      select v_ob.amount+coalesce(sum(a.amount_delta),0) into v_effective
        from public.client_financial_obligation_adjustments a where a.obligation_id=v_ob.id;
      if p_partial_amount<>v_effective then
        insert into public.client_financial_obligation_adjustments(owner_id,client_id,obligation_id,amount_delta,reason)
        values(v_owner,v_service.client_id,v_ob.id,p_partial_amount-v_effective,'Agreed partial service outcome: '||btrim(p_reason));
      end if;
    end if;
    if v_ob.status<>v_target_status then
      insert into public.client_financial_obligation_events(owner_id,client_id,obligation_id,old_status,new_status,reason)
      values(v_owner,v_ob.client_id,v_ob.id,v_ob.status,v_target_status,'Service financial outcome changed');
      update public.client_financial_obligations set status=v_target_status,updated_at=clock_timestamp() where id=v_ob.id;
    end if;
  end if;
end; $$;

create function public.record_client_service_outcome_history()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.client_timeline_events(owner_id,client_id,service_item_id,event_type,actor_id,metadata)
  values(new.owner_id,new.client_id,new.service_item_id,'service_financial_outcome_changed',new.actor_id,
    jsonb_build_object('previous_outcome',new.previous_outcome,'new_outcome',new.new_outcome));
  insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
  values(new.owner_id,new.actor_id,'update','financial_service_outcome',new.service_item_id,
    jsonb_build_object('previous_outcome',new.previous_outcome,'new_outcome',new.new_outcome));
  return new;
end; $$;

create function public.reject_client_service_outcome_history_mutation()
returns trigger language plpgsql set search_path='' as $$
begin
  raise exception 'service outcome history is append-only';
end; $$;

drop trigger service_complete_financial_due on public.client_service_items;
drop function public.progress_success_fee_when_service_completes();
create trigger client_service_outcome_history_audit after insert on public.client_service_outcome_history
for each row execute function public.record_client_service_outcome_history();
create trigger client_service_outcome_history_no_update_delete before update or delete on public.client_service_outcome_history
for each row execute function public.reject_client_service_outcome_history_mutation();

alter table public.client_service_outcome_history enable row level security;
create policy client_service_outcome_history_owner_read on public.client_service_outcome_history
  for select to authenticated using(owner_id=auth.uid() and public.is_admin());
create policy client_service_outcome_history_aal2 on public.client_service_outcome_history as restrictive
  for all to authenticated using((auth.jwt()->>'aal')='aal2') with check((auth.jwt()->>'aal')='aal2');
revoke all on public.client_service_outcome_history from public,anon,authenticated;
grant select on public.client_service_outcome_history to authenticated;

alter function public.set_service_financial_terms(uuid,numeric,text,text,date,text,text) owner to postgres;
alter function public.set_client_financial_obligation_status(uuid,text,text) owner to postgres;
alter function public.set_client_service_financial_outcome(uuid,text,text,numeric) owner to postgres;
alter function public.record_client_service_outcome_history() owner to postgres;
alter function public.reject_client_service_outcome_history_mutation() owner to postgres;
revoke all on function public.set_service_financial_terms(uuid,numeric,text,text,date,text,text) from public,anon,authenticated;
revoke all on function public.set_client_financial_obligation_status(uuid,text,text) from public,anon,authenticated;
revoke all on function public.set_client_service_financial_outcome(uuid,text,text,numeric) from public,anon,authenticated;
revoke all on function public.record_client_service_outcome_history() from public,anon,authenticated;
revoke all on function public.reject_client_service_outcome_history_mutation() from public,anon,authenticated;
grant execute on function public.set_service_financial_terms(uuid,numeric,text,text,date,text,text) to authenticated;
grant execute on function public.set_client_financial_obligation_status(uuid,text,text) to authenticated;
grant execute on function public.set_client_service_financial_outcome(uuid,text,text,numeric) to authenticated;

commit;
