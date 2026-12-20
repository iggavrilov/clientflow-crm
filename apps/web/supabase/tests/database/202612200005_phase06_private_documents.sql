-- Run only in the disposable local Supabase database after Phase 06 migration.
-- Catalog assertions use no client data and do not create storage objects.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

select ok((select relrowsecurity from pg_class where oid='public.client_documents'::regclass),'document metadata has RLS enabled');
select ok(not has_table_privilege('anon','public.client_documents','select'),'anon cannot read document metadata');
select ok(has_table_privilege('authenticated','public.client_documents','select'),'authenticated role can read through RLS');
select ok(not has_table_privilege('authenticated','public.client_documents','insert'),'authenticated role cannot insert metadata directly');
select ok(not has_table_privilege('authenticated','public.client_documents','update'),'authenticated role cannot update metadata directly');
select ok(not has_table_privilege('authenticated','public.client_documents','delete'),'authenticated role cannot delete metadata');
select ok(not has_table_privilege('authenticated','public.client_documents','truncate'),'authenticated role cannot truncate metadata');
select ok(exists(select 1 from pg_trigger where tgrelid='public.client_documents'::regclass and tgname='client_documents_no_delete' and not tgisinternal),'permanent metadata deletion is guarded');
select ok(exists(select 1 from storage.buckets where id='archiveflow-private-documents' and public=false),'document bucket is private');
select ok(exists(select 1 from storage.buckets where id='archiveflow-private-documents' and file_size_limit=26214400 and allowed_mime_types=array['application/pdf','image/jpeg','image/png']),'bucket MIME and size restrictions are configured');
select ok(exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='archiveflow_document_upload' and roles @> array['authenticated']::name[]),'private object upload policy is installed for authenticated role');
select ok(exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='archiveflow_document_download' and roles @> array['authenticated']::name[]),'private object read policy is installed for authenticated role');
select ok(not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname in ('archiveflow_document_upload','archiveflow_document_download') and (coalesce(qual,'')||coalesce(with_check,'')) not like '%aal%'),'storage policies include an AAL restriction');
select ok((select count(*)=12 and bool_and(prosecdef) and bool_and(pg_get_userbyid(proowner)='postgres') and bool_and(proconfig @> array['search_path=""']) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('reserve_client_document','finalize_client_document','create_client_document_category','update_client_document_metadata','fail_client_document_upload','expire_stale_client_document_upload','audit_client_document_cleanup','record_client_document_cleanup_completed','archive_client_document','authorize_client_document_download','set_client_avatar','set_client_document_association')),'document RPCs are postgres-owned SECURITY DEFINER with empty search_path');
select ok((select count(*)=12 and bool_and(not has_function_privilege('anon',p.oid,'execute')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('reserve_client_document','finalize_client_document','create_client_document_category','update_client_document_metadata','fail_client_document_upload','expire_stale_client_document_upload','audit_client_document_cleanup','record_client_document_cleanup_completed','archive_client_document','authorize_client_document_download','set_client_avatar','set_client_document_association')),'anonymous role cannot execute document RPCs');
select ok((select count(*)=11 and bool_and(has_function_privilege('authenticated',p.oid,'execute')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('reserve_client_document','create_client_document_category','update_client_document_metadata','fail_client_document_upload','expire_stale_client_document_upload','audit_client_document_cleanup','record_client_document_cleanup_completed','archive_client_document','authorize_client_document_download','set_client_avatar','set_client_document_association')),'authenticated role can call guarded document RPCs');
select ok((select count(*)=3 and bool_and(relrowsecurity) from pg_class where oid in ('public.client_document_categories'::regclass,'public.client_document_associations'::regclass,'public.client_avatar_links'::regclass)),'category, association and avatar metadata have RLS enabled');
select ok(not has_function_privilege('authenticated','public.capture_client_document_audit()','execute'),'audit trigger helper is not directly executable');
select ok(not has_function_privilege('authenticated','public.finalize_client_document(uuid,text,uuid)','execute'),'authenticated users cannot bypass server validation');
select ok(has_function_privilege('service_role','public.finalize_client_document(uuid,text,uuid)','execute'),'trusted validator role can finalize documents');

select * from finish();
rollback;
