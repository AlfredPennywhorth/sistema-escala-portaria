-- SQL19: leitura e auditoria agregada exclusivamente; sem DML/DDL/GRANT.
-- Executar apenas com projeto blue-sky-02214231 / branch br-plain-recipe-b61kv29s
-- / banco portaria_importacao_20261130. A conexão seleciona a branch; SQL valida
-- database + comentário + owner, mas não pode certificar sozinho a branch Neon.
-- Saída não contém e-mail, UUID, senha, JWT ou vínculo individual.
SELECT
  current_database() = 'portaria_importacao_20261130' AS expected_database,
  current_user = 'rodizio_portas_owner' AS expected_role,
  (SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname=current_database())
    = 'isolated-import:br-plain-recipe-b61kv29s:20261130' AS expected_marker,
  (SELECT count(*) FROM neon_auth."user") = 3 AS three_identities,
  (SELECT count(DISTINCT id) FROM neon_auth."user") = 3 AS unique_identities,
  (SELECT count(*) FROM public.usuarios_auxiliares) = 0 AS no_imported_links,
  (SELECT count(*) FROM public.auxiliares) = 9 AS auxiliares_unchanged,
  (SELECT count(*) FROM public.restricoes_auxiliares) = 8 AS restrictions_unchanged,
  (SELECT count(*) FROM public.rodizios) = 9 AS rodizios_unchanged,
  (SELECT count(*) FROM public.rodizio_itens) = 432 AS items_unchanged,
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.usuarios_auxiliares'::regclass) AS identity_rls_enabled,
  has_table_privilege('authenticated','public.usuarios_auxiliares','SELECT') AS auth_profile_read,
  (NOT has_table_privilege('anonymous','public.usuarios_auxiliares','SELECT')
    AND NOT has_any_column_privilege('anonymous','public.usuarios_auxiliares','SELECT')) AS anon_profile_denied,
  (NOT has_table_privilege('authenticated','public.usuarios_auxiliares','INSERT')
    AND NOT has_any_column_privilege('authenticated','public.usuarios_auxiliares','INSERT')) AS auth_insert_denied,
  (NOT has_table_privilege('authenticated','public.usuarios_auxiliares','UPDATE')
    AND NOT has_any_column_privilege('authenticated','public.usuarios_auxiliares','UPDATE')) AS auth_update_denied,
  NOT has_table_privilege('authenticated','public.usuarios_auxiliares','DELETE') AS auth_delete_denied,
  has_function_privilege('authenticated','public.usuario_atual_id()','EXECUTE') AS identity_helper_allowed,
  has_function_privilege('authenticated','public.usuario_tem_perfil(text)','EXECUTE') AS profile_helper_allowed,
  (SELECT count(*) FROM pg_policies
    WHERE schemaname='public' AND tablename='usuarios_auxiliares') = 1
    AND EXISTS(
      SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='usuarios_auxiliares'
      AND policyname='usuarios_select' AND cmd='SELECT' AND roles=ARRAY['authenticated']::name[]
      AND permissive='PERMISSIVE' AND with_check IS NULL
      AND qual='((user_id = ( SELECT usuario_atual_id() AS usuario_atual_id)) OR ( SELECT usuario_tem_perfil(''admin''::text) AS usuario_tem_perfil))'
    ) AS expected_rls_policy,
  EXISTS(
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.usuarios_auxiliares'::regclass
      AND contype='u' AND pg_get_constraintdef(oid)='UNIQUE (user_id)'
  ) AS unique_user_link,
  EXISTS(
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.usuarios_auxiliares'::regclass
      AND contype='f' AND pg_get_constraintdef(oid)='FOREIGN KEY (user_id) REFERENCES neon_auth."user"(id) ON DELETE CASCADE'
  ) AS foreign_key_auth_user;
