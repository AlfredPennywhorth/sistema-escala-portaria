import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../migration/neon/18_identity_read_grants_REVIEW_ONLY.sql', import.meta.url), 'utf8');

test('SQL18 is explicitly gated to the isolated restore database and operator authorization', () => {
  assert.match(sql, /\\if :\{\?authorize_sql18\}/);
  assert.match(sql, /GRANT_IDENTITY_READ_20261207/);
  assert.match(sql, /current_database\(\) IS DISTINCT FROM 'portaria_importacao_20261130'/);
  assert.match(sql, /current_user IS DISTINCT FROM 'rodizio_portas_owner'/);
  assert.match(sql, /isolated-import:br-plain-recipe-b61kv29s:20261130/);
  assert.match(sql, /identity counts changed/);
  assert.match(sql, /RLS definition changed/);
});

test('SQL18 only enables authenticated identity read and its two RLS helpers', () => {
  const grants = sql.split('\n').map(line => line.trim()).filter(line => line.startsWith('GRANT '));
  assert.deepEqual(grants, [
    'GRANT SELECT ON TABLE public.usuarios_auxiliares TO authenticated;',
    'GRANT EXECUTE ON FUNCTION public.usuario_atual_id() TO authenticated;',
    'GRANT EXECUTE ON FUNCTION public.usuario_tem_perfil(text) TO authenticated;',
  ]);
  assert.match(sql, /has_table_privilege\('anonymous','public\.usuarios_auxiliares','SELECT'\)/);
  assert.match(sql, /has_table_privilege\('authenticated','public\.usuarios_auxiliares','INSERT'\)/);
  assert.match(sql, /has_table_privilege\('authenticated','public\.usuarios_auxiliares','UPDATE'\)/);
  assert.match(sql, /has_table_privilege\('authenticated','public\.usuarios_auxiliares','DELETE'\)/);
  assert.match(sql, /COMMIT;/);
});
