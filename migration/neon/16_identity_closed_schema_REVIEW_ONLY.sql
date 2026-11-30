-- REVIEW ONLY. DO NOT RUN without separate authorization and verified Auth installation.
-- Initial closed schema, not a complete application or Data API release.
BEGIN;
DO $$
BEGIN
 IF current_database() IS DISTINCT FROM 'portaria_importacao_20261130'
 OR current_user IS DISTINCT FROM 'rodizio_portas_owner'
 OR (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) IS DISTINCT FROM 'isolated-import:br-plain-recipe-b61kv29s:20261130'
 THEN RAISE EXCEPTION 'wrong destination'; END IF;
 IF to_regclass('neon_auth."user"') IS NULL OR to_regprocedure('auth.uid()') IS NULL
 OR to_regrole('authenticated') IS NULL OR to_regrole('anonymous') IS NULL
 THEN RAISE EXCEPTION 'Auth prerequisites missing'; END IF;
 IF to_regclass('public.usuarios_auxiliares') IS NOT NULL
 OR to_regprocedure('public.usuario_atual_id()') IS NOT NULL
 OR to_regprocedure('public.usuario_tem_perfil(text)') IS NOT NULL
 OR to_regprocedure('public.usuario_tem_vinculo()') IS NOT NULL
 THEN RAISE EXCEPTION 'unexpected existing identity objects'; END IF;
 IF (SELECT atttypid FROM pg_attribute WHERE attrelid='neon_auth."user"'::regclass AND attname='id' AND NOT attisdropped) IS DISTINCT FROM 'uuid'::regtype::oid
 OR (SELECT prorettype FROM pg_proc WHERE oid='auth.uid()'::regprocedure) IS DISTINCT FROM 'uuid'::regtype::oid
 THEN RAISE EXCEPTION 'unsupported identity type'; END IF;
 IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename IN ('auxiliares','restricoes_auxiliares','rodizios','rodizio_itens'))
 THEN RAISE EXCEPTION 'unexpected existing policies'; END IF;
END $$;
LOCK TABLE public.auxiliares,public.restricoes_auxiliares,public.rodizios,public.rodizio_itens IN ACCESS EXCLUSIVE MODE;
CREATE TABLE public.usuarios_auxiliares (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL UNIQUE REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 auxiliar_id uuid REFERENCES public.auxiliares(id) ON DELETE SET NULL,
 perfil text NOT NULL DEFAULT 'auxiliar' CHECK (perfil IN ('admin','auxiliar','coordenadora')),
 created_at timestamptz DEFAULT now()
);
ALTER TABLE public.usuarios_auxiliares ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.usuario_atual_id() RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT auth.uid() $$;
CREATE FUNCTION public.usuario_tem_perfil(p text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.usuarios_auxiliares v WHERE v.user_id=(SELECT auth.uid()) AND v.perfil=p) $$;
CREATE FUNCTION public.usuario_tem_vinculo() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.usuarios_auxiliares v WHERE v.user_id=(SELECT auth.uid())) $$;
REVOKE ALL ON FUNCTION public.usuario_atual_id(),public.usuario_tem_perfil(text),public.usuario_tem_vinculo() FROM PUBLIC,authenticated,anonymous;
REVOKE ALL ON public.auxiliares,public.restricoes_auxiliares,public.rodizios,public.rodizio_itens,public.usuarios_auxiliares FROM PUBLIC,authenticated,anonymous;
-- No client grants in this phase. Proposed policy is inert without grants.
CREATE POLICY usuarios_select ON public.usuarios_auxiliares FOR SELECT TO authenticated USING (user_id=(SELECT public.usuario_atual_id()) OR (SELECT public.usuario_tem_perfil('admin')));
-- Detect inherited or column privileges rather than silently accepting them.
DO $$
DECLARE t text; r text; p text;
BEGIN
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
END $$;
-- Deliberate rollback: this artifact is a rehearsal proposal only.
ROLLBACK;
