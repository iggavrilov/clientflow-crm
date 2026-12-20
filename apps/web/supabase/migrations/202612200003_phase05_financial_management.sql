-- Phase 05: client-centric financial ledger. Additive and transactional.
-- All money is stored as exact NUMERIC(18,2); no exchange-rate API is used.

alter table public.clients add column preferred_settlement_currency text not null default 'MDL'
  check (preferred_settlement_currency in ('MDL','EUR','USD','RUB','RON'));

alter table public.client_service_items
  add column agreed_fee_amount numeric(18,2) check (agreed_fee_amount is null or agreed_fee_amount >= 0),
  add column fee_currency text check (fee_currency is null or fee_currency in ('MDL','EUR','USD','RUB','RON')),
  add column payment_condition text check (payment_condition is null or payment_condition in ('free','advance','after_success','specified_date','custom')),
  add column payment_condition_details text,
  add column fee_due_on date,
  add column planned_government_fee numeric(18,2) check (planned_government_fee is null or planned_government_fee >= 0),
  add column planned_government_fee_currency text check (planned_government_fee_currency is null or planned_government_fee_currency in ('MDL','EUR','USD','RUB','RON')),
  add column government_fee_included_in_price boolean not null default false;
alter table public.client_service_items add constraint client_service_fee_currency_pair_check
  check ((agreed_fee_amount is null)=(fee_currency is null));
alter table public.client_service_items add constraint client_service_government_fee_currency_pair_check
  check ((planned_government_fee is null)=(planned_government_fee_currency is null));

create table public.client_financial_expenses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  service_item_id uuid,
  category text not null check (category in ('government_fee','archive_fee','asp_fee','apostille_fee','notary_fee','translation','transportation','courier_delivery','other')),
  description text not null check (length(btrim(description)) between 1 and 300),
  amount numeric(18,2) not null check (amount > 0),
  currency text not null check (currency in ('MDL','EUR','USD','RUB','RON')),
  expense_date date not null,
  paid_at date,
  institution_or_recipient text,
  payer text not null check (payer in ('owner','client','third_party')),
  reimbursement_required boolean not null default false,
  included_in_service_price boolean not null default false,
  status text not null default 'incurred' check (status in ('planned','incurred','paid','cancelled')),
  internal_notes text,
  receipt_reference text,
  correction_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, client_id, owner_id),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict,
  foreign key (service_item_id, client_id, owner_id) references public.client_service_items(id, client_id, owner_id) on delete restrict,
  check ((status='paid' and paid_at is not null) or (status<>'paid' and paid_at is null)),
  check (payer <> 'client' or not reimbursement_required),
  check (not included_in_service_price or not reimbursement_required)
);
create index client_financial_expenses_owner_client_date_idx on public.client_financial_expenses(owner_id,client_id,expense_date desc);
create index client_financial_expenses_owner_currency_status_idx on public.client_financial_expenses(owner_id,currency,status,expense_date desc);

create table public.client_financial_obligations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  service_item_id uuid,
  expense_id uuid,
  kind text not null check (kind in ('service_fee','expense_reimbursement')),
  description text not null check (length(btrim(description)) between 1 and 300),
  amount numeric(18,2) not null check (amount >= 0),
  currency text not null check (currency in ('MDL','EUR','USD','RUB','RON')),
  payment_condition text not null check (payment_condition in ('free','advance','after_success','specified_date','custom','expense_reimbursement')),
  status text not null default 'future' check (status in ('future','due','cancelled')),
  due_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, client_id, owner_id),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict,
  foreign key (service_item_id, client_id, owner_id) references public.client_service_items(id, client_id, owner_id) on delete restrict,
  foreign key (expense_id, client_id, owner_id) references public.client_financial_expenses(id, client_id, owner_id) on delete restrict,
  check ((kind='service_fee' and service_item_id is not null and expense_id is null) or
         (kind='expense_reimbursement' and service_item_id is null and expense_id is not null))
);
create unique index client_financial_service_fee_once_idx on public.client_financial_obligations(service_item_id) where kind='service_fee';
create unique index client_financial_expense_reimbursement_once_idx on public.client_financial_obligations(expense_id) where kind='expense_reimbursement';
create index client_financial_obligations_owner_client_idx on public.client_financial_obligations(owner_id,client_id,status,currency);

create table public.client_financial_obligation_adjustments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  obligation_id uuid not null,
  amount_delta numeric(18,2) not null check (amount_delta <> 0),
  reason text not null check (length(btrim(reason)) between 3 and 500),
  created_at timestamptz not null default now(),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict,
  foreign key (obligation_id, client_id, owner_id) references public.client_financial_obligations(id,client_id,owner_id) on delete restrict
);
create index client_financial_adjustments_owner_client_idx on public.client_financial_obligation_adjustments(owner_id,client_id,created_at desc);
create index client_financial_adjustments_obligation_idx on public.client_financial_obligation_adjustments(obligation_id,created_at);

create table public.client_financial_payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  direction text not null check (direction in ('receipt','refund')),
  payment_type text not null check (payment_type in ('advance','service_fee','expense_reimbursement','other','refund')),
  amount numeric(18,2) not null check (amount > 0),
  currency text not null check (currency in ('MDL','EUR','USD','RUB','RON')),
  payment_date date not null,
  payment_method text not null check (payment_method in ('cash','bank_transfer','card_transfer','international_transfer','other')),
  transaction_reference text,
  notes text,
  reverses_payment_id uuid,
  created_at timestamptz not null default now(),
  unique (id, client_id, owner_id),
  foreign key (client_id, owner_id) references public.clients(id, owner_id) on delete restrict,
  foreign key (reverses_payment_id, client_id, owner_id) references public.client_financial_payments(id,client_id,owner_id) on delete restrict,
  check ((direction='receipt' and reverses_payment_id is null and payment_type <> 'refund') or
         (direction='refund' and reverses_payment_id is not null and payment_type='refund'))
);
create index client_financial_payments_owner_client_date_idx on public.client_financial_payments(owner_id,client_id,payment_date desc);
create index client_financial_payments_owner_currency_date_idx on public.client_financial_payments(owner_id,currency,payment_date desc);

create table public.client_financial_payment_allocations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  payment_id uuid not null,
  obligation_id uuid not null,
  amount numeric(18,2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (payment_id,obligation_id),
  unique (id,client_id,owner_id),
  foreign key (client_id,owner_id) references public.clients(id,owner_id) on delete restrict,
  foreign key (payment_id,client_id,owner_id) references public.client_financial_payments(id,client_id,owner_id) on delete restrict,
  foreign key (obligation_id,client_id,owner_id) references public.client_financial_obligations(id,client_id,owner_id) on delete restrict
);
create index client_financial_allocations_owner_client_idx on public.client_financial_payment_allocations(owner_id,client_id);
create index client_financial_allocations_obligation_idx on public.client_financial_payment_allocations(obligation_id);

create table public.client_financial_allocation_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  allocation_id uuid not null,
  old_amount numeric(18,2) not null check (old_amount >= 0),
  new_amount numeric(18,2) not null check (new_amount >= 0),
  reason text not null check (length(btrim(reason)) between 3 and 500),
  created_at timestamptz not null default now(),
  foreign key (client_id,owner_id) references public.clients(id,owner_id) on delete restrict,
  foreign key (allocation_id,client_id,owner_id) references public.client_financial_payment_allocations(id,client_id,owner_id) on delete restrict
);
create index client_financial_allocation_events_allocation_idx on public.client_financial_allocation_events(allocation_id,created_at desc);

create table public.client_financial_history (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  service_item_id uuid,
  entity_type text not null check (entity_type in ('expense','obligation','obligation_adjustment','payment','allocation','conversion')),
  entity_id uuid not null,
  event_type text not null check (event_type ~ '^[a-z][a-z0-9_]*$'),
  metadata jsonb not null default '{}'::jsonb check (pg_column_size(metadata)<=2048),
  actor_id uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (client_id,owner_id) references public.clients(id,owner_id) on delete restrict,
  foreign key (service_item_id,client_id,owner_id) references public.client_service_items(id,client_id,owner_id) on delete restrict
);
create index client_financial_history_owner_client_time_idx on public.client_financial_history(owner_id,client_id,created_at desc);

create table public.client_currency_conversions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  source_currency text not null check (source_currency in ('MDL','EUR','USD','RUB','RON')),
  target_currency text not null check (target_currency in ('MDL','EUR','USD','RUB','RON')),
  source_amount numeric(18,2) not null check (source_amount > 0),
  exchange_rate numeric(20,10) not null check (exchange_rate > 0),
  rate_direction text not null check (rate_direction in ('target_per_source','source_per_target')),
  converted_amount numeric(18,2) not null check (converted_amount > 0),
  rate_date date not null,
  rate_source text not null check (length(btrim(rate_source)) between 1 and 160),
  rounding_rule text not null default 'half_up_2' check (rounding_rule='half_up_2'),
  created_at timestamptz not null default now(),
  foreign key (client_id,owner_id) references public.clients(id,owner_id) on delete restrict,
  check (source_currency <> target_currency)
);
create index client_currency_conversions_owner_client_date_idx on public.client_currency_conversions(owner_id,client_id,rate_date desc);

create table public.client_financial_obligation_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  client_id uuid not null,
  obligation_id uuid not null,
  old_status text not null check (old_status in ('future','due','cancelled')),
  new_status text not null check (new_status in ('future','due','cancelled')),
  reason text not null check (length(btrim(reason)) between 3 and 500),
  created_at timestamptz not null default now(),
  foreign key (client_id,owner_id) references public.clients(id,owner_id) on delete restrict,
  foreign key (obligation_id,client_id,owner_id) references public.client_financial_obligations(id,client_id,owner_id) on delete restrict
);
create index client_financial_obligation_events_owner_client_time_idx on public.client_financial_obligation_events(owner_id,client_id,created_at desc);

-- Financial service fee and expense reimbursement obligations are immutable
-- principal rows; changes are append-only signed adjustments.
create function public.set_service_financial_terms(
  p_service_item_id uuid,p_amount numeric,p_currency text,p_condition text,p_due_on date default null,
  p_details text default null,p_reason text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid()); v_client uuid; v_status text; v_id uuid; v_old numeric; v_existing_currency text; v_service_status text;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_amount::text in ('NaN','Infinity','-Infinity') or scale(p_amount)>2 or p_amount < 0 or p_currency not in ('MDL','EUR','USD','RUB','RON') or p_condition not in ('free','advance','after_success','specified_date','custom') then raise exception 'invalid service financial terms' using errcode='22023'; end if;
  if (p_condition='free' and p_amount<>0) or (p_condition<>'free' and p_amount=0) then raise exception 'free services must have zero fee and paid services must have a positive fee' using errcode='22023'; end if;
  if p_condition='specified_date' and p_due_on is null then raise exception 'a due date is required' using errcode='22023'; end if;
  select s.client_id,s.agreed_fee_amount,s.status into v_client,v_old,v_service_status from public.client_service_items s where s.id=p_service_item_id and s.owner_id=v_owner for update;
  if v_client is null then raise exception 'service item is unavailable' using errcode='42501'; end if;
  v_status := case when p_amount=0 or p_condition='advance' or (p_condition='specified_date' and p_due_on<=current_date) or (p_condition='after_success' and v_service_status='completed') then 'due' else 'future' end;
  select o.id,o.currency into v_id,v_existing_currency from public.client_financial_obligations o where o.service_item_id=p_service_item_id and o.kind='service_fee' for update;
  update public.client_service_items set agreed_fee_amount=p_amount,fee_currency=p_currency,payment_condition=p_condition,
    payment_condition_details=nullif(btrim(p_details),''),fee_due_on=p_due_on where id=p_service_item_id and owner_id=v_owner;
  if v_id is null then
    insert into public.client_financial_obligations(owner_id,client_id,service_item_id,kind,description,amount,currency,payment_condition,status,due_on)
    select v_owner,v_client,p_service_item_id,'service_fee',s.title,p_amount,p_currency,p_condition,v_status,p_due_on from public.client_service_items s where s.id=p_service_item_id
    returning id into v_id;
  else
    if p_reason is null or length(btrim(p_reason))<3 then raise exception 'a reason is required to change an agreed fee' using errcode='22023'; end if;
    if v_status='future' and exists(select 1 from public.client_financial_payment_allocations a where a.obligation_id=v_id and a.amount>0) then
      raise exception 'release allocations before changing the fee to a future condition' using errcode='23514';
    end if;
    if p_currency<>v_existing_currency
      and exists(select 1 from public.client_financial_payment_allocations a where a.obligation_id=v_id and a.amount>0) then
      raise exception 'release allocations before changing service fee currency' using errcode='23514';
    end if;
    if p_amount<>v_old then
      if p_amount+coalesce((select sum(a.amount_delta) from public.client_financial_obligation_adjustments a where a.obligation_id=v_id),0)<coalesce((select sum(a.amount) from public.client_financial_payment_allocations a where a.obligation_id=v_id),0) then raise exception 'fee cannot be reduced below allocated payments' using errcode='23514'; end if;
      insert into public.client_financial_obligation_adjustments(owner_id,client_id,obligation_id,amount_delta,reason)
      values(v_owner,v_client,v_id,p_amount-v_old,btrim(p_reason));
    end if;
    update public.client_financial_obligations set currency=p_currency,payment_condition=p_condition,due_on=p_due_on,status=v_status,updated_at=clock_timestamp() where id=v_id;
  end if;
  return v_id;
end; $$;

create function public.create_client_financial_expense(
  p_client_id uuid,p_service_item_id uuid,p_category text,p_description text,p_amount numeric,p_currency text,
  p_expense_date date,p_paid_at date,p_institution_or_recipient text,p_payer text,p_reimbursement_required boolean,
  p_included_in_service_price boolean,p_status text,p_internal_notes text default null,p_receipt_reference text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid()); v_id uuid; v_obligation_status text;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_amount::text in ('NaN','Infinity','-Infinity') or scale(p_amount)>2 or p_amount<=0 or p_currency not in ('MDL','EUR','USD','RUB','RON') or p_payer not in ('owner','client','third_party') or p_status not in ('planned','incurred','paid') then raise exception 'invalid expense values' using errcode='22023'; end if;
  if p_payer='client' and p_reimbursement_required then raise exception 'client-paid expenses cannot be billed again' using errcode='22023'; end if;
  if p_included_in_service_price and p_reimbursement_required then raise exception 'included expenses cannot be charged separately' using errcode='22023'; end if;
  insert into public.client_financial_expenses(owner_id,client_id,service_item_id,category,description,amount,currency,expense_date,paid_at,institution_or_recipient,payer,reimbursement_required,included_in_service_price,status,internal_notes,receipt_reference)
  values(v_owner,p_client_id,p_service_item_id,p_category,btrim(p_description),p_amount,p_currency,p_expense_date,p_paid_at,nullif(btrim(p_institution_or_recipient),''),p_payer,p_reimbursement_required,p_included_in_service_price,p_status,nullif(btrim(p_internal_notes),''),nullif(btrim(p_receipt_reference),'')) returning id into v_id;
  if p_status<>'planned' and p_payer<>'client' and p_reimbursement_required and not p_included_in_service_price then
    v_obligation_status := 'due';
    insert into public.client_financial_obligations(owner_id,client_id,expense_id,kind,description,amount,currency,payment_condition,status,due_on)
    values(v_owner,p_client_id,v_id,'expense_reimbursement',btrim(p_description),p_amount,p_currency,'expense_reimbursement',v_obligation_status,p_expense_date);
  end if;
  return v_id;
end; $$;

create function public.record_client_financial_payment(
  p_client_id uuid,p_direction text,p_payment_type text,p_amount numeric,p_currency text,p_payment_date date,
  p_payment_method text,p_transaction_reference text default null,p_notes text default null,p_reverses_payment_id uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid()); v_original public.client_financial_payments%rowtype; v_refunded numeric; v_allocated numeric; v_id uuid;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_amount::text in ('NaN','Infinity','-Infinity') or scale(p_amount)>2 or p_amount<=0 or p_currency not in ('MDL','EUR','USD','RUB','RON') then raise exception 'invalid payment amount or currency' using errcode='22023'; end if;
  if p_direction='refund' then
    select * into v_original from public.client_financial_payments where id=p_reverses_payment_id and client_id=p_client_id and owner_id=v_owner and direction='receipt' for update;
    if not found or v_original.currency<>p_currency then raise exception 'original receipt is unavailable or currency differs' using errcode='23514'; end if;
    select coalesce(sum(amount),0) into v_refunded from public.client_financial_payments where reverses_payment_id=v_original.id and direction='refund';
    select coalesce(sum(amount),0) into v_allocated from public.client_financial_payment_allocations where payment_id=v_original.id;
    if v_refunded+p_amount+v_allocated>v_original.amount then raise exception 'release allocations before refunding allocated funds' using errcode='23514'; end if;
    p_payment_type := 'refund';
  elsif p_direction<>'receipt' or p_reverses_payment_id is not null or p_payment_type not in ('advance','service_fee','expense_reimbursement','other') then
    raise exception 'invalid receipt/refund direction' using errcode='22023';
  end if;
  insert into public.client_financial_payments(owner_id,client_id,direction,payment_type,amount,currency,payment_date,payment_method,transaction_reference,notes,reverses_payment_id)
  values(v_owner,p_client_id,p_direction,p_payment_type,p_amount,p_currency,p_payment_date,p_payment_method,nullif(btrim(p_transaction_reference),''),nullif(btrim(p_notes),''),p_reverses_payment_id) returning id into v_id;
  return v_id;
end; $$;

create function public.set_client_payment_allocation(p_payment_id uuid,p_obligation_id uuid,p_amount numeric,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid()); v_client uuid; v_pay public.client_financial_payments%rowtype; v_ob public.client_financial_obligations%rowtype; v_existing public.client_financial_payment_allocations%rowtype; v_net numeric; v_used numeric; v_due numeric; v_ob_used numeric; v_id uuid; v_old numeric := 0;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_amount::text in ('NaN','Infinity','-Infinity') or scale(p_amount)>2 or p_amount<0 or p_reason is null or length(btrim(p_reason))<3 then raise exception 'allocation and reason are invalid' using errcode='22023'; end if;
  select * into v_pay from public.client_financial_payments where id=p_payment_id and owner_id=v_owner and direction='receipt' for update;
  select * into v_ob from public.client_financial_obligations where id=p_obligation_id and owner_id=v_owner for update;
  if not found or v_pay.id is null or v_ob.id is null or v_pay.client_id<>v_ob.client_id then raise exception 'payment or obligation is unavailable' using errcode='42501'; end if;
  if v_pay.currency<>v_ob.currency then raise exception 'payment and obligation currencies differ; add an explicit conversion agreement' using errcode='23514'; end if;
  if v_ob.status='future' and v_ob.due_on is not null and v_ob.due_on<=current_date then
    insert into public.client_financial_obligation_events(owner_id,client_id,obligation_id,old_status,new_status,reason)
    values(v_owner,v_ob.client_id,v_ob.id,'future','due','Specified payment date reached');
    update public.client_financial_obligations set status='due',updated_at=clock_timestamp() where id=v_ob.id;
    v_ob.status := 'due';
  end if;
  if v_ob.status<>'due' then raise exception 'obligation is not currently due' using errcode='23514'; end if;
  select * into v_existing from public.client_financial_payment_allocations where payment_id=p_payment_id and obligation_id=p_obligation_id for update;
  if found then v_old := v_existing.amount; v_id := v_existing.id; end if;
  v_net := v_pay.amount-coalesce((select sum(r.amount) from public.client_financial_payments r where r.reverses_payment_id=v_pay.id),0);
  select coalesce(sum(a.amount),0) into v_used from public.client_financial_payment_allocations a where a.payment_id=p_payment_id and a.id is distinct from v_id;
  if v_used+p_amount>v_net then raise exception 'allocation exceeds the unallocated payment amount' using errcode='23514'; end if;
  select v_ob.amount+coalesce(sum(a.amount_delta),0) into v_due from public.client_financial_obligation_adjustments a where a.obligation_id=v_ob.id;
  v_due := v_ob.amount+coalesce((select sum(a.amount_delta) from public.client_financial_obligation_adjustments a where a.obligation_id=v_ob.id),0);
  select coalesce(sum(a.amount),0) into v_ob_used from public.client_financial_payment_allocations a where a.obligation_id=p_obligation_id and a.id is distinct from v_id;
  if v_ob_used+p_amount>v_due then raise exception 'allocation exceeds the obligation balance' using errcode='23514'; end if;
  if v_id is null then
    insert into public.client_financial_payment_allocations(owner_id,client_id,payment_id,obligation_id,amount)
    values(v_owner,v_pay.client_id,p_payment_id,p_obligation_id,p_amount) returning id into v_id;
  else
    update public.client_financial_payment_allocations set amount=p_amount,updated_at=clock_timestamp() where id=v_id;
  end if;
  if v_old is distinct from p_amount then
    insert into public.client_financial_allocation_events(owner_id,client_id,allocation_id,old_amount,new_amount,reason)
    values(v_owner,v_pay.client_id,v_id,v_old,p_amount,btrim(p_reason));
  end if;
  return v_id;
end; $$;

create function public.adjust_client_financial_obligation(p_obligation_id uuid,p_amount_delta numeric,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid()); v_ob public.client_financial_obligations%rowtype; v_effective numeric; v_allocated numeric; v_id uuid;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_amount_delta::text in ('NaN','Infinity','-Infinity') or scale(p_amount_delta)>2 or p_amount_delta=0 or p_reason is null or length(btrim(p_reason))<3 then raise exception 'adjustment and reason are required' using errcode='22023'; end if;
  select * into v_ob from public.client_financial_obligations where id=p_obligation_id and owner_id=v_owner for update;
  if not found then raise exception 'obligation is unavailable' using errcode='42501'; end if;
  select v_ob.amount+coalesce(sum(a.amount_delta),0) into v_effective from public.client_financial_obligation_adjustments a where a.obligation_id=v_ob.id;
  v_effective := v_ob.amount+coalesce((select sum(a.amount_delta) from public.client_financial_obligation_adjustments a where a.obligation_id=v_ob.id),0);
  select coalesce(sum(a.amount),0) into v_allocated from public.client_financial_payment_allocations a where a.obligation_id=v_ob.id;
  if v_effective+p_amount_delta<v_allocated then raise exception 'adjustment cannot reduce obligation below allocations' using errcode='23514'; end if;
  insert into public.client_financial_obligation_adjustments(owner_id,client_id,obligation_id,amount_delta,reason)
  values(v_owner,v_ob.client_id,v_ob.id,p_amount_delta,btrim(p_reason)) returning id into v_id;
  return v_id;
end; $$;

create function public.set_client_financial_obligation_status(p_obligation_id uuid,p_status text,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid()); v_ob public.client_financial_obligations%rowtype; v_allocated numeric;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_status not in ('future','due','cancelled') or p_reason is null or length(btrim(p_reason))<3 then raise exception 'valid status and reason are required' using errcode='22023'; end if;
  select * into v_ob from public.client_financial_obligations where id=p_obligation_id and owner_id=v_owner for update;
  if not found then raise exception 'obligation is unavailable' using errcode='42501'; end if;
  if p_status='due' and v_ob.kind='service_fee' and v_ob.payment_condition='after_success'
     and not exists(select 1 from public.client_service_items s where s.id=v_ob.service_item_id and s.status='completed' and s.owner_id=v_owner) then
    raise exception 'success-conditioned fee is payable only after successful service completion' using errcode='23514';
  end if;
  select coalesce(sum(amount),0) into v_allocated from public.client_financial_payment_allocations where obligation_id=v_ob.id;
  if p_status='cancelled' and v_allocated>0 then raise exception 'release allocations before cancelling an obligation' using errcode='23514'; end if;
  if p_status='future' and v_allocated>0 then raise exception 'release allocations before making an obligation conditional again' using errcode='23514'; end if;
  if v_ob.status<>p_status then
    insert into public.client_financial_obligation_events(owner_id,client_id,obligation_id,old_status,new_status,reason)
    values(v_owner,v_ob.client_id,v_ob.id,v_ob.status,p_status,btrim(p_reason));
    update public.client_financial_obligations set status=p_status,updated_at=clock_timestamp() where id=v_ob.id;
  end if;
end; $$;

create function public.create_client_currency_conversion(p_client_id uuid,p_source_currency text,p_target_currency text,p_source_amount numeric,p_exchange_rate numeric,p_direction text,p_converted_amount numeric,p_rate_date date,p_rate_source text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid()); v_id uuid;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_exchange_rate::text in ('NaN','Infinity','-Infinity') or scale(p_exchange_rate)>10 or p_source_amount::text in ('NaN','Infinity','-Infinity') or scale(p_source_amount)>2 or p_converted_amount::text in ('NaN','Infinity','-Infinity') or scale(p_converted_amount)>2 or p_exchange_rate<=0 or p_source_amount<=0 or p_converted_amount<=0 then raise exception 'conversion values must be positive and within supported precision' using errcode='22023'; end if;
  if p_direction not in ('target_per_source','source_per_target') or p_source_currency=p_target_currency then raise exception 'invalid conversion currencies or direction' using errcode='22023'; end if;
  if p_converted_amount<>(case when p_direction='target_per_source' then round(p_source_amount*p_exchange_rate,2) else round(p_source_amount/p_exchange_rate,2) end) then raise exception 'converted amount does not match the saved rate and rounding rule' using errcode='23514'; end if;
  insert into public.client_currency_conversions(owner_id,client_id,source_currency,target_currency,source_amount,exchange_rate,rate_direction,converted_amount,rate_date,rate_source)
  values(v_owner,p_client_id,p_source_currency,p_target_currency,p_source_amount,p_exchange_rate,p_direction,p_converted_amount,p_rate_date,btrim(p_rate_source)) returning id into v_id;
  return v_id;
end; $$;

create function public.set_service_planned_government_fee(p_service_item_id uuid,p_amount numeric,p_currency text,p_included boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid());
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_amount::text in ('NaN','Infinity','-Infinity') or scale(p_amount)>2 or p_amount<0 or p_currency not in ('MDL','EUR','USD','RUB','RON') then raise exception 'invalid planned fee' using errcode='22023'; end if;
  update public.client_service_items set planned_government_fee=p_amount,planned_government_fee_currency=p_currency,government_fee_included_in_price=p_included where id=p_service_item_id and owner_id=v_owner;
  if not found then raise exception 'service item is unavailable' using errcode='42501'; end if;
end; $$;

create function public.update_client_financial_expense(p_expense_id uuid,p_status text,p_paid_at date,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid()); v_exp public.client_financial_expenses%rowtype; v_obligation uuid;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if p_status not in ('planned','incurred','paid','cancelled') or p_reason is null or length(btrim(p_reason))<3 then raise exception 'status and reason are required' using errcode='22023'; end if;
  select * into v_exp from public.client_financial_expenses where id=p_expense_id and owner_id=v_owner for update;
  if not found then raise exception 'expense is unavailable' using errcode='42501'; end if;
  if v_exp.status='cancelled' then raise exception 'cancelled expenses require a new corrective record' using errcode='23514'; end if;
  if v_exp.status='paid' and p_status<>'paid' then raise exception 'a paid expense remains paid; record a reasoned correction instead' using errcode='23514'; end if;
  if v_exp.status='incurred' and p_status not in ('incurred','paid') then raise exception 'an incurred expense cannot return to planned or cancelled' using errcode='23514'; end if;
  if p_status='paid' and p_paid_at is null then raise exception 'payment date is required' using errcode='22023'; end if;
  update public.client_financial_expenses set status=p_status,paid_at=case when p_status='paid' then p_paid_at else null end,correction_reason=btrim(p_reason) where id=p_expense_id;
  select id into v_obligation from public.client_financial_obligations where expense_id=p_expense_id and kind='expense_reimbursement' for update;
  if p_status='cancelled' and v_obligation is not null then
    if exists(select 1 from public.client_financial_payment_allocations where obligation_id=v_obligation and amount>0) then raise exception 'release allocations before cancelling expense' using errcode='23514'; end if;
    perform public.set_client_financial_obligation_status(v_obligation,'cancelled',btrim(p_reason));
  elsif p_status<>'planned' and v_exp.payer<>'client' and v_exp.reimbursement_required and not v_exp.included_in_service_price and v_obligation is null then
    insert into public.client_financial_obligations(owner_id,client_id,expense_id,kind,description,amount,currency,payment_condition,status,due_on)
    values(v_owner,v_exp.client_id,v_exp.id,'expense_reimbursement',v_exp.description,v_exp.amount,v_exp.currency,'expense_reimbursement','due',v_exp.expense_date);
  end if;
end; $$;

create function public.edit_client_financial_expense(p_expense_id uuid,p_description text,p_category text,p_amount numeric,p_currency text,p_expense_date date,p_payer text,p_reimbursement_required boolean,p_included boolean,p_recipient text,p_receipt_reference text,p_internal_notes text,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare v_owner uuid := (select auth.uid()); v_exp public.client_financial_expenses%rowtype; v_obligation uuid; v_allocated numeric; v_effective numeric;
begin
  if v_owner is null or not public.is_admin() then raise exception 'administrator AAL2 access is required' using errcode='42501'; end if;
  if length(btrim(coalesce(p_description,''))) not between 1 and 300 or length(coalesce(p_internal_notes,''))>2000 or p_amount::text in ('NaN','Infinity','-Infinity') or scale(p_amount)>2 or p_amount<=0 or p_currency not in ('MDL','EUR','USD','RUB','RON') or p_payer not in ('owner','client','third_party') or p_reason is null or length(btrim(p_reason))<3 then raise exception 'expense values and correction reason are required' using errcode='22023'; end if;
  if (p_payer='client' and p_reimbursement_required) or (p_included and p_reimbursement_required) then raise exception 'expense cannot be billed again' using errcode='22023'; end if;
  select * into v_exp from public.client_financial_expenses where id=p_expense_id and owner_id=v_owner for update;
  if not found or v_exp.status='cancelled' then raise exception 'expense is unavailable' using errcode='42501'; end if;
  select id into v_obligation from public.client_financial_obligations where expense_id=p_expense_id and kind='expense_reimbursement' for update;
  if v_obligation is not null then
    select coalesce(sum(amount),0) into v_allocated from public.client_financial_payment_allocations where obligation_id=v_obligation;
    select o.amount+coalesce(sum(a.amount_delta),0) into v_effective from public.client_financial_obligations o left join public.client_financial_obligation_adjustments a on a.obligation_id=o.id where o.id=v_obligation group by o.amount;
    if p_amount<v_allocated and p_reimbursement_required then raise exception 'expense cannot be reduced below allocated payments' using errcode='23514'; end if;
    if p_currency<>v_exp.currency and v_allocated>0 then raise exception 'release allocations before changing expense currency' using errcode='23514'; end if;
    if not p_reimbursement_required or p_included or p_payer='client' then
      if v_allocated>0 then raise exception 'release allocations before changing reimbursement status' using errcode='23514'; end if;
      perform public.set_client_financial_obligation_status(v_obligation,'cancelled',btrim(p_reason));
    else
      if p_amount<>v_effective then
        insert into public.client_financial_obligation_adjustments(owner_id,client_id,obligation_id,amount_delta,reason)
        values(v_owner,v_exp.client_id,v_obligation,p_amount-v_effective,btrim(p_reason));
      end if;
      if p_currency<>v_exp.currency then update public.client_financial_obligations set currency=p_currency where id=v_obligation; end if;
      if exists(select 1 from public.client_financial_obligations where id=v_obligation and status='cancelled') then
        perform public.set_client_financial_obligation_status(v_obligation,'due',btrim(p_reason));
      end if;
    end if;
  elsif v_exp.status<>'planned' and p_reimbursement_required and not p_included and p_payer<>'client' then
    insert into public.client_financial_obligations(owner_id,client_id,expense_id,kind,description,amount,currency,payment_condition,status,due_on)
    values(v_owner,v_exp.client_id,v_exp.id,'expense_reimbursement',btrim(p_description),p_amount,p_currency,'expense_reimbursement','due',p_expense_date);
  end if;
  update public.client_financial_expenses set description=btrim(p_description),category=p_category,amount=p_amount,currency=p_currency,expense_date=p_expense_date,payer=p_payer,reimbursement_required=p_reimbursement_required,included_in_service_price=p_included,institution_or_recipient=nullif(btrim(p_recipient),''),receipt_reference=nullif(btrim(p_receipt_reference),''),internal_notes=nullif(btrim(p_internal_notes),''),correction_reason=btrim(p_reason) where id=p_expense_id;
end; $$;

create function public.record_client_financial_history()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_row jsonb := to_jsonb(new); v_old jsonb; v_client uuid := (v_row->>'client_id')::uuid; v_owner uuid := (v_row->>'owner_id')::uuid; v_service uuid; v_entity text := tg_table_name; v_event text; v_id uuid := (v_row->>'id')::uuid; v_actor uuid := (select auth.uid()); v_meta jsonb := '{}'::jsonb;
begin
  if tg_op='UPDATE' then v_old := to_jsonb(old); end if;
  if tg_table_name='client_financial_payment_allocations' then v_entity:='allocation'; v_event:='financial_payment_allocated';
  elsif tg_table_name='client_financial_allocation_events' then v_entity:='allocation'; v_event:='financial_allocation_corrected';
  elsif tg_table_name='client_financial_obligation_adjustments' then v_entity:='obligation_adjustment'; v_event:='financial_obligation_adjusted';
  elsif tg_table_name='client_financial_obligation_events' then v_entity:='obligation'; v_event:='financial_obligation_status_changed';
  elsif tg_table_name='client_financial_expenses' then v_entity:='expense'; v_event:=case when tg_op='UPDATE' then 'financial_expense_updated' else 'financial_expense_recorded' end;
  elsif tg_table_name='client_financial_payments' then v_entity:='payment'; v_event:=case when v_row->>'direction'='refund' then 'financial_refund_recorded' else 'financial_payment_recorded' end;
  elsif tg_table_name='client_financial_obligations' then v_entity:='obligation'; v_event:=case when tg_op='UPDATE' then 'financial_obligation_updated' else 'financial_obligation_created' end;
  else v_entity:='conversion'; v_event:='financial_conversion_recorded'; end if;
  v_service := nullif(v_row->>'service_item_id','')::uuid;
  v_meta := jsonb_strip_nulls(jsonb_build_object('currency',v_row->>'currency','amount',coalesce(v_row->>'amount',v_row->>'amount_delta'),'category',v_row->>'category','payer',v_row->>'payer','status',v_row->>'status','direction',v_row->>'direction','payment_condition',v_row->>'payment_condition','reason',v_row->>'correction_reason','old_amount',v_old->>'amount','old_currency',v_old->>'currency','old_status',v_old->>'status','old_allocation',v_old->>'amount'));
  insert into public.client_financial_history(owner_id,client_id,service_item_id,entity_type,entity_id,event_type,metadata,actor_id)
  values(v_owner,v_client,v_service,v_entity,v_id,v_event,v_meta,case when v_actor=v_owner then v_actor else null end);
  insert into public.client_timeline_events(owner_id,client_id,service_item_id,event_type,actor_id,metadata)
  values(v_owner,v_client,v_service,v_event,case when v_actor=v_owner then v_actor else null end,v_meta);
  insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
  values(v_owner,case when v_actor=v_owner then v_actor else null end,lower(tg_op),'financial_'||v_entity,v_id,v_meta);
  return new;
end; $$;

create function public.record_planned_government_fee_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_actor uuid := (select auth.uid()); v_meta jsonb;
begin
  if old.planned_government_fee is not distinct from new.planned_government_fee
     and old.planned_government_fee_currency is not distinct from new.planned_government_fee_currency
     and old.government_fee_included_in_price is not distinct from new.government_fee_included_in_price then return new; end if;
  v_meta := jsonb_build_object('old_amount',old.planned_government_fee,'old_currency',old.planned_government_fee_currency,
    'amount',new.planned_government_fee,'currency',new.planned_government_fee_currency,'included_in_price',new.government_fee_included_in_price);
  insert into public.client_financial_history(owner_id,client_id,service_item_id,entity_type,entity_id,event_type,metadata,actor_id)
  values(new.owner_id,new.client_id,new.id,'obligation',new.id,'financial_planned_government_fee_changed',v_meta,case when v_actor=new.owner_id then v_actor else null end);
  insert into public.client_timeline_events(owner_id,client_id,service_item_id,event_type,actor_id,metadata)
  values(new.owner_id,new.client_id,new.id,'financial_planned_government_fee_changed',case when v_actor=new.owner_id then v_actor else null end,v_meta);
  insert into public.audit_events(owner_id,actor_id,action,target_type,target_id,metadata)
  values(new.owner_id,case when v_actor=new.owner_id then v_actor else null end,'update','financial_planned_government_fee',new.id,v_meta);
  return new;
end; $$;

create function public.reject_client_financial_delete()
returns trigger language plpgsql set search_path='' as $$ begin raise exception 'financial records are retained; record a correction or reversal'; end; $$;
create function public.touch_client_financial_updated_at()
returns trigger language plpgsql set search_path='' as $$ begin new.updated_at:=clock_timestamp(); return new; end; $$;

create trigger client_financial_expenses_touch before update on public.client_financial_expenses for each row execute function public.touch_client_financial_updated_at();
create trigger client_financial_obligations_touch before update on public.client_financial_obligations for each row execute function public.touch_client_financial_updated_at();
create trigger client_financial_allocations_touch before update on public.client_financial_payment_allocations for each row execute function public.touch_client_financial_updated_at();
create trigger client_financial_expenses_history after insert or update on public.client_financial_expenses for each row execute function public.record_client_financial_history();
create trigger client_financial_obligations_history after insert or update on public.client_financial_obligations for each row execute function public.record_client_financial_history();
create trigger client_financial_obligation_adjustments_history after insert on public.client_financial_obligation_adjustments for each row execute function public.record_client_financial_history();
create trigger client_financial_obligation_events_history after insert on public.client_financial_obligation_events for each row execute function public.record_client_financial_history();
create trigger client_financial_payments_history after insert on public.client_financial_payments for each row execute function public.record_client_financial_history();
create trigger client_financial_allocations_history after insert or update on public.client_financial_payment_allocations for each row execute function public.record_client_financial_history();
create trigger client_financial_allocation_events_history after insert on public.client_financial_allocation_events for each row execute function public.record_client_financial_history();
create trigger client_currency_conversions_history after insert on public.client_currency_conversions for each row execute function public.record_client_financial_history();
create trigger client_services_planned_fee_history after update of planned_government_fee,planned_government_fee_currency,government_fee_included_in_price on public.client_service_items for each row execute function public.record_planned_government_fee_change();

create trigger client_financial_expenses_no_delete before delete on public.client_financial_expenses for each row execute function public.reject_client_financial_delete();
create trigger client_financial_obligations_no_delete before delete on public.client_financial_obligations for each row execute function public.reject_client_financial_delete();
create trigger client_financial_adjustments_no_delete before delete on public.client_financial_obligation_adjustments for each row execute function public.reject_client_financial_delete();
create trigger client_financial_payments_no_delete before delete on public.client_financial_payments for each row execute function public.reject_client_financial_delete();
create trigger client_financial_allocations_no_delete before delete on public.client_financial_payment_allocations for each row execute function public.reject_client_financial_delete();
create trigger client_financial_allocation_events_no_delete before delete on public.client_financial_allocation_events for each row execute function public.reject_client_financial_delete();
create trigger client_financial_history_no_delete before delete on public.client_financial_history for each row execute function public.reject_client_financial_delete();
create trigger client_financial_conversions_no_delete before delete on public.client_currency_conversions for each row execute function public.reject_client_financial_delete();
create trigger client_financial_obligation_events_no_delete before delete on public.client_financial_obligation_events for each row execute function public.reject_client_financial_delete();

create function public.progress_success_fee_when_service_completes()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.status is distinct from new.status and new.status='completed' then
    update public.client_financial_obligations set status='due',updated_at=clock_timestamp()
    where service_item_id=new.id and owner_id=new.owner_id and kind='service_fee' and payment_condition='after_success' and status='future';
  end if;
  return new;
end; $$;
create trigger service_complete_financial_due after update of status on public.client_service_items for each row execute function public.progress_success_fee_when_service_completes();

alter table public.client_financial_expenses enable row level security;
alter table public.client_financial_obligations enable row level security;
alter table public.client_financial_obligation_adjustments enable row level security;
alter table public.client_financial_payments enable row level security;
alter table public.client_financial_payment_allocations enable row level security;
alter table public.client_financial_allocation_events enable row level security;
alter table public.client_financial_history enable row level security;
alter table public.client_currency_conversions enable row level security;
alter table public.client_financial_obligation_events enable row level security;

create policy client_financial_expenses_owner_read on public.client_financial_expenses for select to authenticated using(owner_id=auth.uid() and public.is_admin());
create policy client_financial_expenses_aal2 on public.client_financial_expenses as restrictive for all to authenticated using((auth.jwt()->>'aal')='aal2') with check((auth.jwt()->>'aal')='aal2');
create policy client_financial_obligations_owner_read on public.client_financial_obligations for select to authenticated using(owner_id=auth.uid() and public.is_admin());
create policy client_financial_obligations_aal2 on public.client_financial_obligations as restrictive for all to authenticated using((auth.jwt()->>'aal')='aal2') with check((auth.jwt()->>'aal')='aal2');
create policy client_financial_adjustments_owner_read on public.client_financial_obligation_adjustments for select to authenticated using(owner_id=auth.uid() and public.is_admin());
create policy client_financial_adjustments_aal2 on public.client_financial_obligation_adjustments as restrictive for all to authenticated using((auth.jwt()->>'aal')='aal2') with check((auth.jwt()->>'aal')='aal2');
create policy client_financial_payments_owner_read on public.client_financial_payments for select to authenticated using(owner_id=auth.uid() and public.is_admin());
create policy client_financial_payments_aal2 on public.client_financial_payments as restrictive for all to authenticated using((auth.jwt()->>'aal')='aal2') with check((auth.jwt()->>'aal')='aal2');
create policy client_financial_allocations_owner_read on public.client_financial_payment_allocations for select to authenticated using(owner_id=auth.uid() and public.is_admin());
create policy client_financial_allocations_aal2 on public.client_financial_payment_allocations as restrictive for all to authenticated using((auth.jwt()->>'aal')='aal2') with check((auth.jwt()->>'aal')='aal2');
create policy client_financial_allocation_events_owner_read on public.client_financial_allocation_events for select to authenticated using(owner_id=auth.uid() and public.is_admin());
create policy client_financial_allocation_events_aal2 on public.client_financial_allocation_events as restrictive for all to authenticated using((auth.jwt()->>'aal')='aal2') with check((auth.jwt()->>'aal')='aal2');
create policy client_financial_history_owner_read on public.client_financial_history for select to authenticated using(owner_id=auth.uid() and public.is_admin());
create policy client_financial_history_aal2 on public.client_financial_history as restrictive for all to authenticated using((auth.jwt()->>'aal')='aal2') with check((auth.jwt()->>'aal')='aal2');
create policy client_currency_conversions_owner_read on public.client_currency_conversions for select to authenticated using(owner_id=auth.uid() and public.is_admin());
create policy client_currency_conversions_aal2 on public.client_currency_conversions as restrictive for all to authenticated using((auth.jwt()->>'aal')='aal2') with check((auth.jwt()->>'aal')='aal2');
create policy client_financial_obligation_events_owner_read on public.client_financial_obligation_events for select to authenticated using(owner_id=auth.uid() and public.is_admin());
create policy client_financial_obligation_events_aal2 on public.client_financial_obligation_events as restrictive for all to authenticated using((auth.jwt()->>'aal')='aal2') with check((auth.jwt()->>'aal')='aal2');

revoke all on public.client_financial_expenses,public.client_financial_obligations,public.client_financial_obligation_adjustments,
  public.client_financial_payments,public.client_financial_payment_allocations,public.client_financial_allocation_events,
  public.client_financial_history,public.client_currency_conversions,public.client_financial_obligation_events from public,anon,authenticated;
grant select on public.client_financial_expenses,public.client_financial_obligations,public.client_financial_obligation_adjustments,
  public.client_financial_payments,public.client_financial_payment_allocations,public.client_financial_allocation_events,
  public.client_financial_history,public.client_currency_conversions,public.client_financial_obligation_events to authenticated;
grant update (preferred_settlement_currency) on public.clients to authenticated;

alter function public.set_service_financial_terms(uuid,numeric,text,text,date,text,text) owner to postgres;
alter function public.create_client_financial_expense(uuid,uuid,text,text,numeric,text,date,date,text,text,boolean,boolean,text,text,text) owner to postgres;
alter function public.record_client_financial_payment(uuid,text,text,numeric,text,date,text,text,text,uuid) owner to postgres;
alter function public.set_client_payment_allocation(uuid,uuid,numeric,text) owner to postgres;
alter function public.adjust_client_financial_obligation(uuid,numeric,text) owner to postgres;
alter function public.set_client_financial_obligation_status(uuid,text,text) owner to postgres;
alter function public.create_client_currency_conversion(uuid,text,text,numeric,numeric,text,numeric,date,text) owner to postgres;
alter function public.set_service_planned_government_fee(uuid,numeric,text,boolean) owner to postgres;
alter function public.update_client_financial_expense(uuid,text,date,text) owner to postgres;
alter function public.edit_client_financial_expense(uuid,text,text,numeric,text,date,text,boolean,boolean,text,text,text,text) owner to postgres;
alter function public.record_client_financial_history() owner to postgres;
alter function public.record_planned_government_fee_change() owner to postgres;
alter function public.reject_client_financial_delete() owner to postgres;
alter function public.touch_client_financial_updated_at() owner to postgres;
alter function public.progress_success_fee_when_service_completes() owner to postgres;

revoke all on function public.set_service_financial_terms(uuid,numeric,text,text,date,text,text) from public,anon,authenticated;
revoke all on function public.create_client_financial_expense(uuid,uuid,text,text,numeric,text,date,date,text,text,boolean,boolean,text,text,text) from public,anon,authenticated;
revoke all on function public.record_client_financial_payment(uuid,text,text,numeric,text,date,text,text,text,uuid) from public,anon,authenticated;
revoke all on function public.set_client_payment_allocation(uuid,uuid,numeric,text) from public,anon,authenticated;
revoke all on function public.adjust_client_financial_obligation(uuid,numeric,text) from public,anon,authenticated;
revoke all on function public.set_client_financial_obligation_status(uuid,text,text) from public,anon,authenticated;
revoke all on function public.create_client_currency_conversion(uuid,text,text,numeric,numeric,text,numeric,date,text) from public,anon,authenticated;
revoke all on function public.set_service_planned_government_fee(uuid,numeric,text,boolean) from public,anon,authenticated;
revoke all on function public.update_client_financial_expense(uuid,text,date,text) from public,anon,authenticated;
revoke all on function public.edit_client_financial_expense(uuid,text,text,numeric,text,date,text,boolean,boolean,text,text,text,text) from public,anon,authenticated;
revoke all on function public.record_client_financial_history() from public,anon,authenticated;
revoke all on function public.record_planned_government_fee_change() from public,anon,authenticated;
revoke all on function public.reject_client_financial_delete() from public,anon,authenticated;
revoke all on function public.touch_client_financial_updated_at() from public,anon,authenticated;
revoke all on function public.progress_success_fee_when_service_completes() from public,anon,authenticated;
grant execute on function public.set_service_financial_terms(uuid,numeric,text,text,date,text,text) to authenticated;
grant execute on function public.create_client_financial_expense(uuid,uuid,text,text,numeric,text,date,date,text,text,boolean,boolean,text,text,text) to authenticated;
grant execute on function public.record_client_financial_payment(uuid,text,text,numeric,text,date,text,text,text,uuid) to authenticated;
grant execute on function public.set_client_payment_allocation(uuid,uuid,numeric,text) to authenticated;
grant execute on function public.adjust_client_financial_obligation(uuid,numeric,text) to authenticated;
grant execute on function public.set_client_financial_obligation_status(uuid,text,text) to authenticated;
grant execute on function public.create_client_currency_conversion(uuid,text,text,numeric,numeric,text,numeric,date,text) to authenticated;
grant execute on function public.set_service_planned_government_fee(uuid,numeric,text,boolean) to authenticated;
grant execute on function public.update_client_financial_expense(uuid,text,date,text) to authenticated;
grant execute on function public.edit_client_financial_expense(uuid,text,text,numeric,text,date,text,boolean,boolean,text,text,text,text) to authenticated;

-- Preserve existing service editing while making new financial columns writable only through checked RPCs.
revoke update on public.client_service_items from authenticated;
grant update (item_reference,parent_service_item_id,service_catalog_id,institution_id,title,category,description,
  person_to_whom,application_number,date_ordered,date_submitted,expected_completion_date,actual_receipt_date,
  delivery_date,status,internal_comments,follow_up_at,priority,archived_at) on public.client_service_items to authenticated;
