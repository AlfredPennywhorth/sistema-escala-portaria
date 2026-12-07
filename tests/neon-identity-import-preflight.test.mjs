import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../migration/neon/19_identity_import_preflight_READ_ONLY.sql', import.meta.url), 'utf8');
const uncommented = sql.replace(/--[^\n]*/g, '');

test('SQL19 contains only a SELECT and no write or privilege statements', () => {
  assert.match(uncommented.trimStart(), /^SELECT\b/);
  assert.doesNotMatch(uncommented, /^\s*(?:GRANT|REVOKE|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|MERGE)\b/gim);
});

test('SQL19 rejects any additional RLS policy, not just verifies the expected one exists', () => {
  assert.match(sql, /SELECT count\(\*\) FROM pg_policies\s+WHERE schemaname='public' AND tablename='usuarios_auxiliares'\) = 1/);
  assert.match(sql, /policyname='usuarios_select'/);
  assert.match(sql, /permissive='PERMISSIVE'/);
  assert.match(sql, /with_check IS NULL/);
});

test('SQL19 denies column-level SELECT, INSERT and UPDATE grants as well as table grants', () => {
  for (const rolePrivilege of [
    "'anonymous','public.usuarios_auxiliares','SELECT'",
    "'authenticated','public.usuarios_auxiliares','INSERT'",
    "'authenticated','public.usuarios_auxiliares','UPDATE'",
  ]) {
    assert.ok(sql.includes('has_table_privilege('+rolePrivilege+')'));
    assert.ok(sql.includes('has_any_column_privilege('+rolePrivilege+')'));
  }
  assert.match(sql, /NOT has_table_privilege\('authenticated','public.usuarios_auxiliares','DELETE'\)/);
});

test('SQL19 never prints identities or profile rows', () => {
  assert.doesNotMatch(sql, /SELECT\s+\*/i);
  assert.match(sql, /count\(DISTINCT id\)/);
  assert.match(sql, /isolated-import:br-plain-recipe-b61kv29s:20261130/);
});
