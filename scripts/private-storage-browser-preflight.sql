-- READ ONLY. Run in the explicitly verified staging project before any prepare
-- migration. Returns metadata and aggregate counts only: no object/file names,
-- company/profile/user IDs, email, factor IDs, factor secrets or recovery data.
-- Standard Supabase auth.mfa_factors must exist; if it does not, omit only the
-- final totp_admin_counts CTE/result and report that prerequisite as unavailable.
-- Policy names/roles/expressions are schema metadata intentionally retained in
-- full, with a deterministic MD5 to compare before/after qualification.
begin read only;
-- Refuse silently filtered inventories if this session cannot bypass RLS.
set local row_security=off;

with wanted_buckets(bucket_id) as (
 values ('documents'::text),('layouts'::text),('logos'::text)
), bucket_metadata as (
 select w.bucket_id,
        b.id is not null as bucket_exists,
        b.public as public_reads_enabled,
        b.file_size_limit,
        b.allowed_mime_types
 from wanted_buckets w left join storage.buckets b on b.id=w.bucket_id
), private_paths as (
 select o.bucket_id,
        exists(select 1 from public.companies c where c.id::text=split_part(o.name,'/',1)) as recognised_company,
        coalesce(o.name !~ '^[0-9a-fA-F-]{36}/[^/].*'
          or o.name ~ '[[:cntrl:]]' or position(chr(92) in o.name)>0
          or o.name ~ '(^|/)\.\.?(/|$)' or o.name ~ '//' or o.name ~ '/$'
          or o.name ~* '%(2e|2f|5c|00)',true) as malformed_path
 from storage.objects o where o.bucket_id in ('documents','layouts')
), path_counts as (
 select w.bucket_id,count(p.bucket_id) as object_count,
        count(*) filter(where p.bucket_id is not null and p.recognised_company) as recognised_company_objects,
        count(*) filter(where p.bucket_id is not null and not p.recognised_company) as unknown_company_objects,
        count(*) filter(where p.bucket_id is not null and p.malformed_path) as malformed_path_objects,
        count(*) filter(where p.bucket_id is not null and p.recognised_company and not p.malformed_path) as qualified_company_path_objects
 from wanted_buckets w left join private_paths p on p.bucket_id=w.bucket_id
 where w.bucket_id in ('documents','layouts') group by w.bucket_id
), storage_rls as (
 select c.relname as relation,c.relrowsecurity as rls_enabled,c.relforcerowsecurity as rls_forced
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='storage' and c.relname in ('objects','buckets')
), storage_policies as (
 select policyname,permissive,roles,cmd,qual as using_expression,with_check as check_expression,
        md5(concat_ws('|',policyname,permissive,roles::text,cmd,coalesce(qual,''),coalesce(with_check,''))) as definition_md5
 from pg_policies where schemaname='storage' and tablename='objects'
), totp_admin_counts as (
 select wanted.role,'totp'::text as factor_type,count(p.id) as active_administrators,
        count(p.id) filter(where f.verified>0) as administrators_with_verified_totp,
        count(p.id) filter(where coalesce(f.verified,0)=0) as administrators_without_verified_totp,
        coalesce(sum(f.verified),0)::bigint as verified_totp_factors,
        coalesce(sum(f.unverified),0)::bigint as unverified_totp_factors
 from (values ('admin'::text),('sephs_admin'::text)) wanted(role)
 left join public.profiles p on p.role::text=wanted.role and p.status::text='active'
 left join lateral (
   select count(*) filter(where mf.status::text='verified') as verified,
          count(*) filter(where mf.status::text='unverified') as unverified
   from auth.mfa_factors mf where mf.user_id=p.id and mf.factor_type::text='totp'
 ) f on true
 group by wanted.role
)
select 'bucket_metadata'::text as section,coalesce(jsonb_agg(to_jsonb(q) order by q.bucket_id),'[]'::jsonb) as metadata from bucket_metadata q
union all
select 'private_path_counts',coalesce(jsonb_agg(to_jsonb(q) order by q.bucket_id),'[]'::jsonb) from path_counts q
union all
select 'storage_rls',coalesce(jsonb_agg(to_jsonb(q) order by q.relation),'[]'::jsonb) from storage_rls q
union all
select 'storage_object_policies',coalesce(jsonb_agg(to_jsonb(q) order by q.policyname),'[]'::jsonb) from storage_policies q
union all
select 'active_admin_totp_counts',coalesce(jsonb_agg(to_jsonb(q) order by q.role),'[]'::jsonb) from totp_admin_counts q;

rollback;
