-- Read-only inventory scoped to the two approved synthetic administrators.
-- Run with `supabase db query --remote=<archiveflow-dev-ref> --read-only --file ...`.
with synthetic_owners as (
  select id, email
  from auth.users
  where email in ('qa-admin@archiveflow.example', 'qa-admin-b@archiveflow.example')
), docs as (
  select d.id, d.owner_id, d.client_id, d.request_id, d.storage_path, d.status,
         d.created_at, d.updated_at, d.byte_size, d.content_type, d.sha256
  from public.client_documents d
  join synthetic_owners so on so.id = d.owner_id
), physical as (
  select o.name as storage_path,
         case when o.metadata->>'size' ~ '^[0-9]+$'
              then (o.metadata->>'size')::bigint else null end as byte_size,
         lower(coalesce(o.metadata->>'mimetype', o.metadata->>'contentType', '')) as content_type
  from storage.objects o
  join synthetic_owners so
    on o.bucket_id = 'archiveflow-private-documents'
   and o.name like so.id::text || '/%'
), fixture_rows as (
  select d.id, d.owner_id, d.client_id, d.request_id, d.storage_path, d.status,
         d.created_at, d.updated_at, d.byte_size, d.content_type, d.sha256,
         p.storage_path is not null as physical_object_exists,
         p.byte_size as physical_byte_size,
         p.content_type as physical_content_type
  from docs d
  left join physical p using (storage_path)
)
select jsonb_build_object(
  'synthetic_owner_count', (select count(*) from synthetic_owners),
  'metadata_rows', (select count(*) from docs),
  'metadata_bytes', coalesce((select sum(byte_size) from docs), 0),
  'status_counts', coalesce((select jsonb_object_agg(status, row_count)
    from (select status, count(*) as row_count from docs group by status) s), '{}'::jsonb),
  'physical_objects', (select count(*) from physical),
  'physical_bytes', coalesce((select sum(byte_size) from physical), 0),
  'missing_available_objects', (select count(*) from docs d where d.status = 'available'
    and not exists (select 1 from physical p where p.storage_path = d.storage_path)),
  'metadata_without_object', (select count(*) from docs d
    where not exists (select 1 from physical p where p.storage_path = d.storage_path)),
  'object_without_metadata', (select count(*) from physical p
    where not exists (select 1 from docs d where d.storage_path = p.storage_path)),
  'available_size_or_mime_mismatches', (select count(*) from fixture_rows f
    where f.status = 'available' and f.physical_object_exists
      and (f.physical_byte_size is distinct from f.byte_size
        or f.physical_content_type is distinct from lower(f.content_type))),
  'archived_objects', (select count(*) from fixture_rows where status = 'archived' and physical_object_exists),
  'incomplete_objects', (select count(*) from fixture_rows where status in ('uploading','failed') and physical_object_exists),
  'legacy_failed_path_mismatches', (select count(*) from docs d
    where d.status = 'failed' and d.storage_path <> d.owner_id::text || '/' || d.id::text || '/content'),
  'unexpected_path_mismatches', (select count(*) from docs d
    where d.status <> 'failed' and d.storage_path <> d.owner_id::text || '/' || d.id::text || '/content'),
  'fixtures', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at) from fixture_rows f
    where f.id in (
      '29ab17ca-2d39-45c0-a37e-83cdbd93cc6b'::uuid,
      '0cbb9eb0-0e00-4032-8565-8096a7940d4c'::uuid,
      'cdf668c7-3985-4313-a056-3dcbe905e6e1'::uuid,
      'e45c1d57-4fcc-432f-b9fd-d6d00a0a921c'::uuid,
      '9d363711-48e0-497f-b156-780a5919dd90'::uuid
    )), '[]'::jsonb)
) as synthetic_document_storage_reconciliation;
