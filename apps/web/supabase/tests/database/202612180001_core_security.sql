-- Run only against a disposable local Supabase database after db reset/migration.
-- Fixtures are synthetic and the transaction rolls back all Auth/business rows.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('f1000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'security-admin@example.invalid', '', now(), '{}', '{"name":"Synthetic Admin"}', now(), now()),
  ('f1000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'security-user@example.invalid', '', now(), '{}', '{"name":"Synthetic User"}', now(), now());
update public.profiles set is_admin = true where id = 'f1000000-0000-4000-8000-000000000001';

insert into public.clients(id, owner_id, first_name, status)
values ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 'Synthetic', 'prospect'),
       ('f2000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000002', 'Other', 'prospect');
insert into public.leads(id, owner_id, client_id, inquiry)
values ('f3000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'Synthetic inquiry');

select ok(not has_table_privilege('anon', 'public.clients', 'select'), 'anon has no client SELECT privilege');
select ok(not has_table_privilege('authenticated', 'public.audit_events', 'insert'), 'authenticated cannot insert audit events');
select ok(not has_table_privilege('authenticated', 'public.lead_status_history', 'insert'), 'authenticated cannot insert status history');
select ok(not has_table_privilege('authenticated', 'public.clients', 'delete'), 'authenticated cannot delete clients');
select ok(not has_table_privilege('authenticated', 'public.profiles', 'update'), 'authenticated cannot promote profiles');
select is((select count(*)::int from public.audit_events where action='administrator_role_changed' and target_id='f1000000-0000-4000-8000-000000000001'), 1, 'administrator role promotion is audited');

set local request.jwt.claim.sub = 'f1000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is_empty('select id from public.clients', 'administrator at AAL1 cannot read business rows');
select throws_ok($$insert into public.clients(owner_id,first_name) values ('f1000000-0000-4000-8000-000000000001','Denied')$$, '42501', null, 'administrator at AAL1 cannot write business rows');
reset role;

set local request.jwt.claim.sub = 'f1000000-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is_empty('select id from public.clients', 'authenticated non-admin cannot read business rows');
select throws_ok($$insert into public.clients(owner_id,first_name) values ('f1000000-0000-4000-8000-000000000002','Denied')$$, '42501', null, 'authenticated non-admin cannot write business rows');
reset role;

set local request.jwt.claim.sub = 'f1000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is((select count(*)::int from public.clients), 1, 'AAL2 administrator reads only owned rows');
select throws_ok($$insert into public.clients(owner_id,first_name) values ('f1000000-0000-4000-8000-000000000002','Cross-owner')$$, '42501', null, 'cross-owner client write is denied by RLS');
select throws_ok($$insert into public.client_contacts(owner_id,client_id,kind,value,normalized_value) values ('f1000000-0000-4000-8000-000000000001','f2000000-0000-4000-8000-000000000002','email','synthetic@example.invalid','synthetic@example.invalid')$$, '23503', null, 'composite FK rejects cross-owner contact reference');
select throws_ok($$insert into public.leads(owner_id,client_id,inquiry) values ('f1000000-0000-4000-8000-000000000001','f2000000-0000-4000-8000-000000000002','Cross-owner')$$, '23503', null, 'composite FK rejects cross-owner lead reference');
select throws_ok($$insert into public.lead_status_history(owner_id,lead_id,new_status,changed_by) values ('f1000000-0000-4000-8000-000000000001','f3000000-0000-4000-8000-000000000001','closed','f1000000-0000-4000-8000-000000000002')$$, '42501', null, 'client cannot fabricate status history');
select throws_ok($$insert into public.audit_events(owner_id,actor_id,action,target_type) values ('f1000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','fake','client')$$, '42501', null, 'client cannot fabricate audit event');
select throws_ok($$update public.profiles set is_admin=true where id='f1000000-0000-4000-8000-000000000002'$$, '42501', null, 'self-promotion blocked by grants');
select is((select count(*)::int from public.lead_status_history where lead_id='f3000000-0000-4000-8000-000000000001'), 1, 'lead insertion automatically records initial status');
select is((select count(*)::int from public.audit_events where target_id='f2000000-0000-4000-8000-000000000001'), 1, 'client insertion automatically records audit event');
select throws_ok($$update public.audit_events set action='tampered' where target_id='f2000000-0000-4000-8000-000000000001'$$, '42501', null, 'client cannot tamper with audit event');
select throws_ok($$delete from public.audit_events where target_id='f2000000-0000-4000-8000-000000000001'$$, '42501', null, 'client cannot delete audit event');
select throws_ok($$truncate public.audit_events$$, '42501', null, 'client cannot truncate audit records');
reset role;

update public.leads set status='contacted' where id='f3000000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.lead_status_history where lead_id='f3000000-0000-4000-8000-000000000001'), 2, 'status change automatically appends history');
select ok((select updated_at > created_at from public.leads where id='f3000000-0000-4000-8000-000000000001'), 'lead update automatically advances updated_at');
update public.clients set status='archived', archived_at=clock_timestamp() where id='f2000000-0000-4000-8000-000000000001';
select is((select status from public.clients where id='f2000000-0000-4000-8000-000000000001'), 'archived', 'client can be archived');
select throws_ok($$delete from public.clients where id='f2000000-0000-4000-8000-000000000001'$$, 'P0001', 'clients must be archived, not deleted', 'database blocks permanent client deletion');

set local request.jwt.claim.sub = 'f1000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select ok((select client_reference ~ '^CL-[0-9]{6,}$' from public.clients where id='f2000000-0000-4000-8000-000000000001'), 'client reference is generated in a human-readable format');
select is((select count(*)::int from public.create_client_with_contacts(
  '{"first_name":"Synthetic Phase03 Contact","last_name":"Fixture"}'::jsonb,
  '[{"kind":"email","value":" QA.Phase03@Example.Invalid ","is_primary":true}]'::jsonb
)), 1, 'client and contact creation RPC is atomic and available at AAL2');
select is((select normalized_value from public.client_contacts c join public.clients cl on cl.id=c.client_id where cl.first_name='Synthetic Phase03 Contact'), 'qa.phase03@example.invalid', 'database canonicalizes contact values');
select is((select count(*)::int from public.create_incoming_request(
  null,
  '{"first_name":"Synthetic Phase03 Request","last_name":"Fixture"}'::jsonb,
  '[]'::jsonb, 'synthetic test', 'SYNTHETIC_PHASE03_REQUEST', 'Free initial assessment', 'Private synthetic note', null
)), 1, 'request RPC creates a new client and request together');
select is((select count(*)::int from public.lead_status_history h join public.leads l on l.id=h.lead_id where l.inquiry='SYNTHETIC_PHASE03_REQUEST'), 1, 'request creation automatically records initial status history');
select is((select count(*)::int from public.convert_incoming_request((select id from public.leads where inquiry='SYNTHETIC_PHASE03_REQUEST'))), 1, 'eligible request can be converted through its guarded RPC');
select is((select status from public.clients c join public.leads l on l.client_id=c.id where l.inquiry='SYNTHETIC_PHASE03_REQUEST'), 'active', 'conversion activates the linked client');
select is((select count(*)::int from public.lead_status_history h join public.leads l on l.id=h.lead_id where l.inquiry='SYNTHETIC_PHASE03_REQUEST'), 2, 'conversion appends status history');
reset role;

select * from finish();
rollback;
