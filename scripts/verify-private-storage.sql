-- Read-only inventory. Run on staging first and retain results with the build ID.
select id,public,file_size_limit from storage.buckets where id in ('documents','layouts','logos') order by id;
select bucket_id,count(*) as objects,
 count(*) filter(where not exists(select 1 from public.companies c where c.id::text=split_part(o.name,'/',1))) as unrecognised_company_paths
from storage.objects o where bucket_id in ('documents','layouts') group by bucket_id;
select policyname,permissive,roles,cmd,qual,with_check from pg_policies where schemaname='storage' and tablename='objects' order by policyname;
select bucket_id,previous_public,activated_at,evidence from public.private_storage_cutover_state order by bucket_id;
-- Required HTTP probes after staging activation (never print tokens):
-- 1. Unauthenticated legacy /object/public/{documents,layouts}/company/path => denied.
-- 2. Company A JWT /object/sign/.../company-A/path => signed; bytes retrievable.
-- 3. Company B JWT with identical known A path => denied for sign/read/update/delete.
-- 4. Inactive A account => denied. Repeat with ordinary A user and admin A.
-- 5. Preview PDF/image/video/text; open/download; Fire + Site Map render and print;
--    generated reports, SDS history, bulletin, course and existing old URLs.
