-- Run only in the disposable local Supabase database after both migrations.
-- Synthetic identities/data only; the transaction rolls all records back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('f1100000-0000-4000-8000-000000000001','authenticated','authenticated','phase04-admin@example.invalid','',now(),'{}','{}',now(),now()),
 ('f1100000-0000-4000-8000-000000000002','authenticated','authenticated','phase04-other@example.invalid','',now(),'{}','{}',now(),now());
update public.profiles set is_admin=true where id='f1100000-0000-4000-8000-000000000001';
insert into public.clients(id,owner_id,first_name,status)
values ('f2100000-0000-4000-8000-000000000001','f1100000-0000-4000-8000-000000000001','Synthetic Phase04','active'),
       ('f2100000-0000-4000-8000-000000000002','f1100000-0000-4000-8000-000000000002','Synthetic Foreign','active');

select ok(not has_table_privilege('anon','public.client_service_items','select'),'anonymous role has no service-item select grant');
select ok(not has_table_privilege('authenticated','public.audit_events','insert'),'authenticated role cannot fabricate audit rows');
select ok(not has_table_privilege('authenticated','public.client_timeline_events','insert'),'authenticated role cannot fabricate client history');
select ok(not has_table_privilege('authenticated','public.client_service_status_history','insert'),'authenticated role cannot fabricate service status history');
select ok(not has_table_privilege('authenticated','public.clients','delete'),'authenticated role cannot permanently delete clients');

set local request.jwt.claim.sub='f1100000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"sub":"f1100000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is_empty('select id from public.client_service_items','administrator AAL1 cannot read service items');
select throws_ok($$select public.create_client_service_item('f2100000-0000-4000-8000-000000000001','Denied')$$,'42501',null,'administrator AAL1 cannot call service-item RPC');
reset role;

set local request.jwt.claim.sub='f1100000-0000-4000-8000-000000000002';
set local request.jwt.claims='{"sub":"f1100000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is_empty('select id from public.client_case_stages','non-admin cannot read case stages');
reset role;

set local request.jwt.claim.sub='f1100000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"sub":"f1100000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is((select count(*)::int from public.client_case_stages where client_id='f2100000-0000-4000-8000-000000000001'),5,'AAL2 admin receives default stages for a new document-request case');
select throws_ok($$update public.clients set case_workflow_key='citizenship' where id='f2100000-0000-4000-8000-000000000001'$$,'22023',null,'case workflow cannot be switched after initialization');
update public.client_case_stages set status='completed' where client_id='f2100000-0000-4000-8000-000000000001' and status='in_progress';
select is((select count(*)::int from public.client_case_stage_history where client_id='f2100000-0000-4000-8000-000000000001'),6,'stage completion automatically appends stage history');
select is((select count(*)::int from public.client_timeline_events where client_id='f2100000-0000-4000-8000-000000000001' and event_type='case_stage_changed'),2,'stage completion automatically appends client timeline');
select is((select count(*)::int from public.audit_events where target_type='client_case_stages' and target_id=(select id from public.client_case_stages where client_id='f2100000-0000-4000-8000-000000000001' and status='completed')),2,'stage insert and update generate protected audit events');
select throws_ok($$insert into public.client_service_items(owner_id,client_id,item_reference,title) values ('f1100000-0000-4000-8000-000000000001','f2100000-0000-4000-8000-000000000002','8.0','Cross owner')$$,'23503',null,'composite FK rejects a cross-owner service client reference');
select is((select count(*)::int from public.create_client_service_item('f2100000-0000-4000-8000-000000000001','Synthetic archive search')),1,'AAL2 admin can create a service item through guarded RPC');
select is((select count(*)::int from public.create_client_service_item('f2100000-0000-4000-8000-000000000001','Synthetic child item',p_parent_service_item_id := (select id from public.client_service_items where client_id='f2100000-0000-4000-8000-000000000001' limit 1))),1,'child service item gets a hierarchical reference');
select ok((select child.item_reference like parent.item_reference || '.%' from public.client_service_items child join public.client_service_items parent on parent.id=child.parent_service_item_id where child.client_id='f2100000-0000-4000-8000-000000000001'),'child reference extends its parent');
select throws_ok($$update public.client_service_items set parent_service_item_id=(select id from public.client_service_items where parent_service_item_id is not null limit 1) where client_id='f2100000-0000-4000-8000-000000000001' and parent_service_item_id is null$$,'23514',null,'database rejects a parent-child cycle');
select is((select count(*)::int from public.client_service_status_history where client_id='f2100000-0000-4000-8000-000000000001'),2,'service creation automatically records initial status history');
select is((select count(*)::int from public.client_timeline_events where client_id='f2100000-0000-4000-8000-000000000001' and event_type='service_item_created'),2,'service creation automatically appends client timeline events');
update public.client_service_items set status='submitted' where client_id='f2100000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.client_service_status_history where client_id='f2100000-0000-4000-8000-000000000001'),4,'service status change automatically appends history');
select ok((select bool_and(updated_at > created_at) from public.client_service_items where client_id='f2100000-0000-4000-8000-000000000001'),'service update automatically advances updated_at');
select throws_ok($$insert into public.audit_events(owner_id,action,target_type) values ('f1100000-0000-4000-8000-000000000001','fake','client')$$,'42501',null,'AAL2 admin cannot fabricate security audit');
select throws_ok($$delete from public.client_service_items where client_id='f2100000-0000-4000-8000-000000000001'$$,'42501',null,'service items cannot be deleted through Data API grants');
select throws_ok($$delete from public.audit_events where owner_id='f1100000-0000-4000-8000-000000000001'$$,'42501',null,'audit rows cannot be deleted');
select throws_ok($$update public.profiles set is_admin=true where id='f1100000-0000-4000-8000-000000000002'$$,'42501',null,'user cannot promote another profile');
update public.clients set status='archived', archived_at=clock_timestamp() where id='f2100000-0000-4000-8000-000000000001';
select is((select status from public.clients where id='f2100000-0000-4000-8000-000000000001'),'archived','client can be archived without deletion');
update public.clients set status='prospect', archived_at=null where id='f2100000-0000-4000-8000-000000000001';
select is((select status from public.clients where id='f2100000-0000-4000-8000-000000000001'),'active','client restore preserves the pre-archive status');
reset role;

select * from finish();
rollback;
