-- Run only in the disposable local Supabase database after the Phase 05 migration.
-- Synthetic identities/data only; the transaction rolls all records back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('f5100000-0000-4000-8000-000000000001','authenticated','authenticated','phase05-admin@example.invalid','',now(),'{}','{}',now(),now()),
 ('f5100000-0000-4000-8000-000000000002','authenticated','authenticated','phase05-other@example.invalid','',now(),'{}','{}',now(),now());
update public.profiles set is_admin=true where id='f5100000-0000-4000-8000-000000000001';
insert into public.clients(id,owner_id,first_name,status)
values ('f5200000-0000-4000-8000-000000000001','f5100000-0000-4000-8000-000000000001','Synthetic Phase05','active'),
       ('f5200000-0000-4000-8000-000000000002','f5100000-0000-4000-8000-000000000002','Synthetic Foreign','active');

select ok(not has_table_privilege('anon','public.client_financial_payments','select'),'anonymous role has no financial select grant');
select ok(not has_table_privilege('authenticated','public.client_financial_payments','insert'),'authenticated role cannot directly insert payments');
select ok(not has_table_privilege('authenticated','public.client_financial_payments','truncate'),'authenticated role cannot truncate payments');
select ok(not has_table_privilege('authenticated','public.client_financial_expenses','update'),'authenticated role cannot directly update expenses');
select ok(not has_table_privilege('authenticated','public.client_financial_history','delete'),'authenticated role cannot delete financial history');
select ok(not has_table_privilege('authenticated','public.audit_events','insert'),'authenticated role cannot fabricate audit records');
select ok((select relrowsecurity from pg_class where oid='public.client_financial_expenses'::regclass),'expense RLS is enabled');
select ok((select relrowsecurity from pg_class where oid='public.client_financial_obligations'::regclass),'obligation RLS is enabled');
select ok((select relrowsecurity from pg_class where oid='public.client_financial_payments'::regclass),'payment RLS is enabled');
select ok((select relrowsecurity from pg_class where oid='public.client_financial_payment_allocations'::regclass),'allocation RLS is enabled');
select ok((select relrowsecurity from pg_class where oid='public.client_financial_history'::regclass),'financial history RLS is enabled');

set local request.jwt.claim.sub='f5100000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"sub":"f5100000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is_empty('select id from public.client_financial_payments','administrator AAL1 cannot read financial payments');
select throws_ok($$select public.record_client_financial_payment('f5200000-0000-4000-8000-000000000001','receipt','advance',10,'EUR',current_date,'cash')$$,'42501',null,'administrator AAL1 cannot create a payment');
reset role;

set local request.jwt.claim.sub='f5100000-0000-4000-8000-000000000002';
set local request.jwt.claims='{"sub":"f5100000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is_empty('select id from public.client_financial_expenses','non-admin cannot read financial expenses');
select throws_ok($$select public.record_client_financial_payment('f5200000-0000-4000-8000-000000000001','receipt','advance',10,'EUR',current_date,'cash')$$,'42501',null,'non-admin cannot create a payment for another owner');
reset role;

set local request.jwt.claim.sub='f5100000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"sub":"f5100000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is((select count(*)::int from public.record_client_financial_payment('f5200000-0000-4000-8000-000000000001','receipt','advance',10,'EUR',current_date,'cash')),1,'AAL2 administrator can record a payment');
select throws_ok($$select public.record_client_financial_payment('f5200000-0000-4000-8000-000000000002','receipt','advance',10,'EUR',current_date,'cash')$$,'42501',null,'cross-owner payment creation is denied');
select throws_ok($$insert into public.client_financial_payments(owner_id,client_id,direction,payment_type,amount,currency,payment_date,payment_method) values ('f5100000-0000-4000-8000-000000000001','f5200000-0000-4000-8000-000000000001','receipt','advance',10,'EUR',current_date,'cash')$$,'42501',null,'direct payment fabrication is denied');
select throws_ok($$insert into public.audit_events(owner_id,action,target_type) values ('f5100000-0000-4000-8000-000000000001','fake','financial')$$,'42501',null,'audit fabrication is denied');
select throws_ok($$delete from public.client_financial_history where client_id='f5200000-0000-4000-8000-000000000001'$$,'42501',null,'financial history deletion is denied');
select ok((select count(*)=1 from public.audit_events where target_type='financial_payment' and owner_id='f5100000-0000-4000-8000-000000000001'),'successful payment automatically records a protected audit event');
select ok((select count(*)=1 from public.client_financial_history where client_id='f5200000-0000-4000-8000-000000000001' and event_type='financial_payment_recorded'),'successful payment automatically records client financial history');
reset role;

select * from finish();
rollback;
