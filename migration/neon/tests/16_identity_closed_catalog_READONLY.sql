\set ON_ERROR_STOP on
-- REVIEW ONLY: catalog checks after a separately authorized closed-schema rehearsal.
-- No JWT simulation: real identity and RPC tests remain required.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
SET LOCAL IntervalStyle = 'iso_8601';
SET LOCAL extra_float_digits = 3;

DO $$
DECLARE t text; r text; p text;
BEGIN
 IF current_database() IS DISTINCT FROM 'portaria_importacao_20261130'
 OR (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) IS DISTINCT FROM 'isolated-import:br-plain-recipe-b61kv29s:20261130'
 THEN RAISE EXCEPTION 'wrong destination'; END IF;
 IF to_regclass('public.usuarios_auxiliares') IS NULL THEN RAISE EXCEPTION 'identity schema absent'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attname='user_id' WHERE c.conrelid='public.usuarios_auxiliares'::regclass AND c.contype='u' AND c.conkey=ARRAY[a.attnum] AND c.convalidated)
 OR NOT EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attname='user_id' WHERE c.conrelid='public.usuarios_auxiliares'::regclass AND c.contype='f' AND c.confrelid='neon_auth."user"'::regclass AND c.conkey=ARRAY[a.attnum] AND c.convalidated)
 THEN RAISE EXCEPTION 'identity constraints missing'; END IF;
 IF (SELECT count(*) FROM public.usuarios_auxiliares) <> 0 THEN RAISE EXCEPTION 'unexpected provisioned links'; END IF;
 IF (SELECT count(*) FROM public.auxiliares) <> 9 OR (SELECT count(*) FROM public.restricoes_auxiliares) <> 8 OR (SELECT count(*) FROM public.rodizios) <> 9 OR (SELECT count(*) FROM public.rodizio_itens) <> 432 THEN RAISE EXCEPTION 'operational count mismatch'; END IF;
 FOREACH t IN ARRAY ARRAY['auxiliares','restricoes_auxiliares','rodizios','rodizio_itens','usuarios_auxiliares'] LOOP
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.'||t)) THEN RAISE EXCEPTION 'RLS missing'; END IF;
  FOREACH r IN ARRAY ARRAY['authenticated','anonymous','anon'] LOOP
   IF to_regrole(r) IS NULL THEN CONTINUE; END IF;
   IF (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname=r) OR pg_has_role(r,'rodizio_portas_owner','MEMBER') THEN RAISE EXCEPTION 'unsafe client role'; END IF;
   FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
    IF has_table_privilege(r,'public.'||t,p) THEN RAISE EXCEPTION 'effective table privilege'; END IF;
   END LOOP;
   FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
    IF has_any_column_privilege(r,'public.'||t,p) THEN RAISE EXCEPTION 'effective column privilege'; END IF;
   END LOOP;
  END LOOP;
 END LOOP;
 FOREACH r IN ARRAY ARRAY['authenticated','anonymous','anon'] LOOP
  IF to_regrole(r) IS NULL THEN CONTINUE; END IF;
  IF has_function_privilege(r,'public.usuario_atual_id()','EXECUTE')
  OR has_function_privilege(r,'public.usuario_tem_perfil(text)','EXECUTE')
  OR has_function_privilege(r,'public.usuario_tem_vinculo()','EXECUTE')
  THEN RAISE EXCEPTION 'identity helper exposed'; END IF;
 END LOOP;
END $$;
DO $$
BEGIN
 IF (SELECT encode(sha256(convert_to(coalesce(string_agg((to_jsonb(t))::text,E'\n' ORDER BY t.id),''),'UTF8')),'hex') FROM public.auxiliares t) IS DISTINCT FROM '069e31c002b034169b094f3615a1a7dc35e6e0871e54380463fb1adcbed2a129' THEN RAISE EXCEPTION 'operational fingerprint mismatch: auxiliares'; END IF;
 IF (SELECT encode(sha256(convert_to(coalesce(string_agg((to_jsonb(t))::text,E'\n' ORDER BY t.id),''),'UTF8')),'hex') FROM public.restricoes_auxiliares t) IS DISTINCT FROM '74884090ba42c71d07dc66c4ae59505f14c29b964a242aa6324a4904ff173c76' THEN RAISE EXCEPTION 'operational fingerprint mismatch: restricoes_auxiliares'; END IF;
 IF (SELECT encode(sha256(convert_to(coalesce(string_agg((to_jsonb(t)-'revisao')::text,E'\n' ORDER BY t.id),''),'UTF8')),'hex') FROM public.rodizios t) IS DISTINCT FROM '0da211a7b9fd13f9ebe9fc126bc682971e46994e3d20cb3ebb6d5a7e5f023f3a' THEN RAISE EXCEPTION 'operational fingerprint mismatch: rodizios'; END IF;
 IF (SELECT encode(sha256(convert_to(coalesce(string_agg((to_jsonb(t))::text,E'\n' ORDER BY t.id),''),'UTF8')),'hex') FROM public.rodizio_itens t) IS DISTINCT FROM '96ffea5c9691bdd412138ed66c977728cb888141a86198ea38a701615a057f9a' THEN RAISE EXCEPTION 'operational fingerprint mismatch: rodizio_itens'; END IF;
END $$;
SELECT 'CLOSED_IDENTITY_CATALOG_OK' AS result;
ROLLBACK;
