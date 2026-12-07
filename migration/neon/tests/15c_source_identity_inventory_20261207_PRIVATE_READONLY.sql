-- SQL15C — PRIVATE OUTPUT; operate only on the local source restore.
-- Do not paste, attach, or commit the results; emails and UUIDs are personal data.
-- Do not run in CI, Neon, or Supabase. Read-only, no mutations.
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
  THEN RAISE EXCEPTION 'SQL15C wrong local restoration target'; END IF;
  IF to_regclass('public.usuarios_auxiliares') IS NULL
    OR to_regclass('auth.users') IS NULL
  THEN RAISE EXCEPTION 'SQL15C source schema missing'; END IF;
  IF (SELECT encode(sha256(convert_to(
         coalesce(string_agg(to_jsonb(t)::text,E'\n' ORDER BY t.id),''),
         'UTF8')),'hex') FROM public.usuarios_auxiliares t)
     IS DISTINCT FROM 'd37e952a2cdd28ad74b48e571a1fd2d6c5e0fab33ad1599fb68c12644cdbf680'
  THEN RAISE EXCEPTION 'SQL15C private source fingerprint mismatch'; END IF;
  IF (SELECT count(*) FROM public.usuarios_auxiliares) <> 4
    OR (SELECT count(DISTINCT user_id) FROM public.usuarios_auxiliares) <> 3
    OR (SELECT count(*) FROM public.usuarios_auxiliares WHERE perfil='admin') <> 4
  THEN RAISE EXCEPTION 'SQL15C unexpected source links'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.usuarios_auxiliares v LEFT JOIN auth.users u ON u.id=v.user_id
    WHERE u.id IS NULL OR u.email_confirmed_at IS NULL OR nullif(btrim(u.email),'') IS NULL
  ) THEN RAISE EXCEPTION 'SQL15C missing or unconfirmed email'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.usuarios_auxiliares
    GROUP BY user_id HAVING count(DISTINCT (to_jsonb(usuarios_auxiliares)-'id'-'created_at'))>1
  ) THEN RAISE EXCEPTION 'SQL15C duplicated user conflict'; END IF;
  IF EXISTS (
    SELECT 1 FROM auth.users u WHERE EXISTS
      (SELECT 1 FROM public.usuarios_auxiliares v WHERE v.user_id=u.id)
    GROUP BY lower(btrim(u.email)) HAVING count(*)>1
  ) THEN RAISE EXCEPTION 'SQL15C duplicated email'; END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE contype='f'
      AND confrelid='public.usuarios_auxiliares'::regclass
  ) THEN RAISE EXCEPTION 'SQL15C source links referenced by FK'; END IF;
END $guard$;

-- This SELECT returns sensitive fields, visible ONLY to the authorized local operator.
-- Never transmit the rows back to the GitHub review, CI, or ChatGPT.
WITH ranked AS (
  SELECT v.*,
    row_number() OVER (PARTITION BY v.user_id
      ORDER BY v.created_at ASC NULLS LAST, v.id ASC) AS rank_within_identity
  FROM public.usuarios_auxiliares v
)
SELECT
  u.email AS private_source_email,
  r.user_id AS private_source_auth_id,
  r.id AS private_original_link_id,
  r.auxiliar_id AS private_auxiliar_id,
  r.perfil AS private_profile,
  r.rank_within_identity = 1 AS proposed_keep,
  r.rank_within_identity AS link_rank
FROM ranked r
JOIN auth.users u ON u.id=r.user_id
ORDER BY lower(btrim(u.email)),r.rank_within_identity;
ROLLBACK;
