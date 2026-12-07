-- SQL15B: private source restore audit, aggregate-only report. REVIEW ONLY.
-- Run only against local PostgreSQL restore 2026-12-07, never against Neon or Supabase.
-- No UUID, email, OTP, JWT, or individual link is returned.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
SET LOCAL IntervalStyle = 'iso_8601';
SET LOCAL extra_float_digits = 3;
DO $guard$
BEGIN
 IF current_database() IS DISTINCT FROM 'portaria_restore_20261207'
 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR inet_server_port() IS DISTINCT FROM 5433
 THEN RAISE EXCEPTION 'SQL15B wrong local restoration target'; END IF;
 IF to_regclass('public.usuarios_auxiliares') IS NULL
 OR to_regclass('auth.users') IS NULL
 THEN RAISE EXCEPTION 'SQL15B source schema missing'; END IF;
 IF (SELECT encode(sha256(convert_to(
         coalesce(string_agg(to_jsonb(t)::text,E'\n' ORDER BY t.id),''),
         'UTF8')),'hex') FROM public.usuarios_auxiliares t)
    IS DISTINCT FROM 'd37e952a2cdd28ad74b48e571a1fd2d6c5e0fab33ad1599fb68c12644cdbf680'
 THEN RAISE EXCEPTION 'SQL15B private source fingerprint mismatch'; END IF;
 IF (SELECT count(*) FROM public.usuarios_auxiliares) <> 4
 OR (SELECT count(DISTINCT user_id) FROM public.usuarios_auxiliares) <> 3
 OR (SELECT count(*) FROM public.usuarios_auxiliares WHERE perfil='admin') <> 4
 THEN RAISE EXCEPTION 'SQL15B unexpected source identity counts'; END IF;
 IF EXISTS (
   SELECT 1 FROM public.usuarios_auxiliares v
   LEFT JOIN auth.users u ON u.id=v.user_id
   WHERE u.id IS NULL OR u.email_confirmed_at IS NULL
      OR nullif(btrim(u.email),'') IS NULL)
 THEN RAISE EXCEPTION 'SQL15B unconfirmed or missing source identity'; END IF;
 IF EXISTS (
   SELECT 1 FROM public.usuarios_auxiliares
   GROUP BY user_id
   HAVING count(DISTINCT (to_jsonb(usuarios_auxiliares)-'id'-'created_at'))>1)
 THEN RAISE EXCEPTION 'SQL15B conflicting duplicated link contents'; END IF;
 IF EXISTS (
   SELECT 1 FROM auth.users u WHERE EXISTS
     (SELECT 1 FROM public.usuarios_auxiliares v WHERE v.user_id=u.id)
   GROUP BY lower(btrim(u.email)) HAVING count(*)>1)
 THEN RAISE EXCEPTION 'SQL15B duplicate confirmed identity emails'; END IF;
 IF EXISTS (SELECT 1 FROM pg_constraint
            WHERE contype='f' AND confrelid='public.usuarios_auxiliares'::regclass)
 THEN RAISE EXCEPTION 'SQL15B source links have incoming foreign keys'; END IF;
END $guard$;
WITH ranked AS (
 SELECT user_id, id,
        row_number() OVER (
          PARTITION BY user_id ORDER BY created_at ASC NULLS LAST, id ASC
        ) AS rn
 FROM public.usuarios_auxiliares
)
SELECT 'SOURCE_RECONCILIATION_REVIEW_ONLY_PASS' AS status,
       count(*) AS source_links,
       count(DISTINCT user_id) AS unique_source_identities,
       count(*) FILTER (WHERE rn=1) AS proposed_keepers,
       count(*) FILTER (WHERE rn>1) AS redundant_links,
       count(DISTINCT user_id) FILTER (WHERE rn>1) AS duplicate_groups
FROM ranked;
ROLLBACK;
