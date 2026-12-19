-- Run only in archiveflow-dev after confirming the synthetic profiles exist.
-- These fixed synthetic IDs match the approved Phase 02.8 API test dataset.
-- INSERT is idempotent and never overwrites existing rows. Trigger-generated
-- audit events are append-only and intentionally remain as test evidence.
begin;

insert into public.clients (id, owner_id, first_name, last_name, status)
values
  ('6d3959cd-f564-4985-af34-a801cca0f81c'::uuid,
   '80ea34ab-6874-4d28-a98c-fc272cc91853'::uuid,
   'SYNTHETIC', 'NONADMIN FOREIGN FIXTURE', 'prospect'),
  ('d1557511-3e80-457d-b238-cdf35d134214'::uuid,
   '1f294dc3-5db0-4480-8049-92548d8b505f'::uuid,
   'SYNTHETIC', 'SECOND ADMIN FOREIGN FIXTURE', 'prospect')
on conflict (id) do nothing;

do $$
begin
  if (
    select count(*)
    from public.clients
    where (id = '6d3959cd-f564-4985-af34-a801cca0f81c'::uuid
        and owner_id = '80ea34ab-6874-4d28-a98c-fc272cc91853'::uuid
        and last_name = 'NONADMIN FOREIGN FIXTURE')
       or (id = 'd1557511-3e80-457d-b238-cdf35d134214'::uuid
        and owner_id = '1f294dc3-5db0-4480-8049-92548d8b505f'::uuid
        and last_name = 'SECOND ADMIN FOREIGN FIXTURE')
  ) <> 2 then
    raise exception 'Synthetic API fixture inventory did not match the approved owners';
  end if;
end;
$$;

select id, owner_id, first_name, last_name, status
from public.clients
where id in (
  '6d3959cd-f564-4985-af34-a801cca0f81c'::uuid,
  'd1557511-3e80-457d-b238-cdf35d134214'::uuid
)
order by id;

commit;
