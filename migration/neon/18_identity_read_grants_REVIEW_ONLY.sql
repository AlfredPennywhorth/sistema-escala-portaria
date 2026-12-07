\set ON_ERROR_STOP on
-- SQL18: REVIEW ONLY. Grant only identity SELECT + RLS helpers for Neon Auth pilot.
-- Do not execute without explicit operator approval for this exact isolated branch.
-- Requires psql variable authorize_sql18='GRANT_IDENTITY_READ_20261207'.
\if :{?authorize_sql18}
\else
  \echo 'SQL18 blocked: missing explicit authorization'
  \quit
\endif
SELECT :'authorize_sql18' = 'GRANT_IDENTITY_READ_20261207' AS sql18_authorized \gset
\if :sql18_authorized
\else
  \echo 'SQL18 blocked: invalid authorization'
  \quit
\endif

BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $guard$
BEGIN
 IF current_database() IS DISTINCT FROM 'portaria_importacao_20261130'
 OR current_user IS DISTINCT FROM 'rodizio_portas_owner'
 OR (SELECT shobj_description(oid,'pg_database')
     FROM pg_database WHERE datname=current_database())
   IS DISTINCT FROM 'isolated-import:br-plain-recipe-b61kv29s:20261130'
 THEN RAISE EXCEPTION 'SQL18 wrong isolated destination'; END IF;
 IF to_regclass('neon_auth."user"') IS NULL
 OR to_regclass('public.usuarios_auxiliares') IS NULL
 OR to_regprocedure('auth.uid()') IS NULL
 OR to_regprocedure('public.usuario_atual_id()') IS NULL
 OR to_regprocedure('public.usuario_tem_perfil(text)') IS NULL
 THEN RAISE EXCEPTION 'SQL18 missing identity prerequisites'; END IF;
 IF (SELECT count(*) FROM public.usuarios_auxiliares) <> 0
 OR (SELECT count(*) FROM neon_auth."user") <> 3
 THEN RAISE EXCEPTION 'SQL18 identity counts changed; re-evaluate'; END IF;
 IF (SELECT count(*) FROM pg_policies
     WHERE schemaname='public' AND tablename='usuarios_auxiliares') <> 1
 OR NOT EXISTS (
   SELECT 1 FROM pg_policies
   WHERE schemaname='public' AND tablename='usuarios_auxiliares'
     AND policyname='usuarios_select' AND cmd='SELECT'
     AND roles=ARRAY['authenticated']::name[]
     AND qual='((user_id = ( SELECT usuario_atual_id() AS usuario_atual_id)) OR ( SELECT usuario_tem_perfil(''admin''::text) AS usuario_tem_perfil))'
 )
 OR NOT (SELECT relrowsecurity FROM pg_class
         WHERE oid='public.usuarios_auxiliares'::regclass)
 THEN RAISE EXCEPTION 'SQL18 RLS definition changed'; END IF;
 IF (SELECT rolbypassrls FROM pg_roles WHERE rolname='authenticated')
 OR pg_has_role('authenticated','rodizio_portas_owner','MEMBER')
 THEN RAISE EXCEPTION 'SQL18 unsafe authenticated role'; END IF;
 IF has_table_privilege('anonymous','public.usuarios_auxiliares','SELECT')
 OR has_table_privilege('authenticated','public.usuarios_auxiliares','INSERT,UPDATE,DELETE')
 THEN RAISE EXCEPTION 'SQL18 unexpected existing table privileges'; END IF;
END $guard$;

-- No write privilege and no exposure to unauthenticated clients.
GRANT SELECT ON TABLE public.usuarios_auxiliares TO authenticated;
GRANT EXECUTE ON FUNCTION public.usuario_atual_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.usuario_tem_perfil(text) TO authenticated;

DO $verify$
BEGIN
 IF NOT has_table_privilege('authenticated','public.usuarios_auxiliares','SELECT')
 OR NOT has_function_privilege('authenticated','public.usuario_atual_id()','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.usuario_tem_perfil(text)','EXECUTE')
 THEN RAISE EXCEPTION 'SQL18 grants missing'; END IF;
 IF has_table_privilege('anonymous','public.usuarios_auxiliares','SELECT')
 OR has_table_privilege('authenticated','public.usuarios_auxiliares','INSERT')
 OR has_table_privilege('authenticated','public.usuarios_auxiliares','UPDATE')
 OR has_table_privilege('authenticated','public.usuarios_auxiliares','DELETE')
 OR has_table_privilege('authenticated','public.auxiliares','SELECT')
 OR has_table_privilege('authenticated','public.rodizios','SELECT')
 OR has_function_privilege('anonymous','public.usuario_atual_id()','EXECUTE')
 OR has_function_privilege('anonymous','public.usuario_tem_perfil(text)','EXECUTE')
 OR (SELECT count(*) FROM public.usuarios_auxiliares) <> 0
 THEN RAISE EXCEPTION 'SQL18 safety postcondition failed'; END IF;
END $verify$;
COMMIT;
SELECT 'SQL18_MINIMAL_IDENTITY_READ_COMMITTED' AS result;
