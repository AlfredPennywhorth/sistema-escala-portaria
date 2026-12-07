-- SQL20 — PRIVATE OUTPUT, destination identity inventory. REVIEW ONLY.
-- Run only in isolated Neon branch br-plain-recipe-b61kv29s.
-- Rows contain emails and UUIDs. NEVER paste results into chat, PR, logs, or CI.
-- This script does not create or link users and does not alter any permission.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM 'portaria_importacao_20261130'
    OR current_user IS DISTINCT FROM 'rodizio_portas_owner'
    OR (SELECT shobj_description(oid, 'pg_database')
        FROM pg_database WHERE datname=current_database())
      IS DISTINCT FROM 'isolated-import:br-plain-recipe-b61kv29s:20261130'
  THEN RAISE EXCEPTION 'SQL20 incorrect Neon isolated destination'; END IF;
  IF to_regclass('neon_auth."user"') IS NULL
    OR to_regclass('public.usuarios_auxiliares') IS NULL
  THEN RAISE EXCEPTION 'SQL20 missing identity schema'; END IF;
  IF (SELECT count(*) FROM neon_auth."user") <> 3
    OR (SELECT count(DISTINCT id) FROM neon_auth."user") <> 3
    OR (SELECT count(*) FROM public.usuarios_auxiliares) <> 0
  THEN RAISE EXCEPTION 'SQL20 unexpected identity or link counts'; END IF;
  IF EXISTS (
    SELECT 1 FROM neon_auth."user"
    WHERE nullif(btrim(email),'') IS NULL
  ) THEN RAISE EXCEPTION 'SQL20 missing destination email'; END IF;
  IF EXISTS (
    SELECT 1 FROM neon_auth."user"
    GROUP BY lower(btrim(email)) HAVING count(*) <> 1
  ) THEN RAISE EXCEPTION 'SQL20 duplicate destination email'; END IF;
END $guard$;

-- Output PRIVATE only; manually compare normalized email and confirmed ownership
-- with SQL15C local-source output; never identify people in public artifacts.
SELECT
  email AS private_neon_auth_email,
  id AS private_destination_auth_id,
  "emailVerified" AS private_neon_email_verified
FROM neon_auth."user"
ORDER BY lower(btrim(email));
ROLLBACK;
