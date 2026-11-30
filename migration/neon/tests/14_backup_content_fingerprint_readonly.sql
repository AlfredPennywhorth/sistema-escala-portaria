-- Compare on source and restored PostgreSQL 17 only. Aggregate fingerprints; no credentials.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
SET LOCAL IntervalStyle = 'iso_8601';
SET LOCAL extra_float_digits = 3;
SELECT 'auxiliares' AS tabela, count(*) AS registros,
 encode(sha256(convert_to(COALESCE(string_agg(to_jsonb(t)::text, E'\n' ORDER BY t.id), ''), 'UTF8')), 'hex') AS sha256
FROM public.auxiliares t
UNION ALL
SELECT 'restricoes_auxiliares' AS tabela, count(*) AS registros,
 encode(sha256(convert_to(COALESCE(string_agg(to_jsonb(t)::text, E'\n' ORDER BY t.id), ''), 'UTF8')), 'hex') AS sha256
FROM public.restricoes_auxiliares t
UNION ALL
SELECT 'rodizios' AS tabela, count(*) AS registros,
 encode(sha256(convert_to(COALESCE(string_agg(to_jsonb(t)::text, E'\n' ORDER BY t.id), ''), 'UTF8')), 'hex') AS sha256
FROM public.rodizios t
UNION ALL
SELECT 'rodizio_itens' AS tabela, count(*) AS registros,
 encode(sha256(convert_to(COALESCE(string_agg(to_jsonb(t)::text, E'\n' ORDER BY t.id), ''), 'UTF8')), 'hex') AS sha256
FROM public.rodizio_itens t
UNION ALL
SELECT 'usuarios_auxiliares' AS tabela, count(*) AS registros,
 encode(sha256(convert_to(COALESCE(string_agg(to_jsonb(t)::text, E'\n' ORDER BY t.id), ''), 'UTF8')), 'hex') AS sha256
FROM public.usuarios_auxiliares t;
SELECT count(*) AS identidades, count(*) FILTER (WHERE email_confirmed_at IS NOT NULL) AS emails_confirmados FROM auth.users;
SELECT count(*) AS grupos_duplicados, count(*) FILTER (WHERE perfis>1 OR auxiliares>1 OR (nulos>0 AND nulos<n)) AS conflitos
FROM (SELECT count(*) n,count(DISTINCT perfil) perfis,count(DISTINCT auxiliar_id) auxiliares,count(*) FILTER (WHERE auxiliar_id IS NULL) nulos FROM public.usuarios_auxiliares GROUP BY user_id HAVING count(*)>1) d;
SELECT count(*) AS itens_historicos_fora_intervalo FROM public.rodizio_itens i JOIN public.rodizios r ON r.id=i.rodizio_id WHERE r.travado AND i.data NOT BETWEEN r.data_inicio AND r.data_fim;
COMMIT;
