-- PRIVATE OUTPUT: local restored snapshot only. Never paste output into chat or Git.
-- Read only; no provisioning or deduplication writes.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
DO $$
BEGIN
 IF current_database() <> 'portaria_restore_20261130' OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet OR inet_server_port() <> 5433 THEN RAISE EXCEPTION 'wrong local restore'; END IF;
 IF (SELECT count(*) FROM public.usuarios_auxiliares) <> 4
 OR (SELECT count(DISTINCT user_id) FROM public.usuarios_auxiliares) <> 3
 OR (SELECT count(*) FROM public.usuarios_auxiliares WHERE perfil='admin') <> 4
 OR EXISTS (SELECT 1 FROM public.usuarios_auxiliares v LEFT JOIN auth.users u ON u.id=v.user_id WHERE u.id IS NULL OR u.email_confirmed_at IS NULL OR nullif(btrim(u.email),'') IS NULL)
 OR EXISTS (SELECT 1 FROM public.usuarios_auxiliares GROUP BY user_id HAVING count(DISTINCT (to_jsonb(usuarios_auxiliares)-'id'-'created_at'))>1)
 OR EXISTS (SELECT 1 FROM auth.users u WHERE EXISTS (SELECT 1 FROM public.usuarios_auxiliares v WHERE v.user_id=u.id) GROUP BY lower(btrim(u.email)) HAVING count(*)>1)
 OR EXISTS (SELECT 1 FROM pg_constraint WHERE contype='f' AND confrelid='public.usuarios_auxiliares'::regclass)
 THEN RAISE EXCEPTION 'identity baseline mismatch'; END IF;
END $$;
-- All original IDs preserved; chosen row is deterministic. Destination UUID remains NULL until verified login.
WITH ranked AS (
 SELECT v.*, row_number() OVER (PARTITION BY user_id ORDER BY created_at ASC NULLS LAST,id ASC) AS rn
 FROM public.usuarios_auxiliares v
)
SELECT r.user_id AS source_auth_id,u.email AS private_confirmed_email,
 r.id AS source_link_id,r.auxiliar_id,r.perfil,r.created_at,
 r.rn=1 AS proposed_keep,NULL::uuid AS verified_destination_auth_id
FROM ranked r JOIN auth.users u ON u.id=r.user_id
ORDER BY r.user_id,r.rn;
ROLLBACK;
