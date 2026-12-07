import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../migration/neon/tests/15c_source_identity_inventory_20261207_PRIVATE_READONLY.sql',import.meta.url),'utf8');
const target=readFileSync(new URL('../migration/neon/tests/20_destination_identity_inventory_PRIVATE_READONLY.sql',import.meta.url),'utf8');

for(const [name,sql] of [['SQL15C',source],['SQL20',target]]) {
 test(name+' is read-only with guarded transaction and rollback',()=>{
   assert.match(sql,/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;/);
   assert.match(sql,/ROLLBACK;/);
   assert.doesNotMatch(sql.replace(/--[^\n]*/g,''),/^\s*(?:GRANT|REVOKE|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|COMMIT)\b/gim);
 });
}
test('SQL15C proves exact source fingerprint and deterministic 4-to-3 selection',()=>{
 assert.match(source,/portaria_restore_20261207/);
 assert.match(source,/inet_server_addr\(\) IS DISTINCT FROM '127.0.0.1'::inet/);
 assert.match(source,/inet_server_port\(\) IS DISTINCT FROM 5433/);
 assert.match(source,/d37e952a2cdd28ad74b48e571a1fd2d6c5e0fab33ad1599fb68c12644cdbf680/);
 assert.match(source,/count\(\*\) FROM public\.usuarios_auxiliares\) <> 4/);
 assert.match(source,/count\(DISTINCT user_id\) FROM public\.usuarios_auxiliares\) <> 3/);
 assert.match(source,/created_at ASC NULLS LAST, v\.id ASC/);
 assert.match(source,/r\.rank_within_identity = 1 AS proposed_keep/);
});
test('SQL20 verifies destination marker, count and email collision without writing',()=>{
 assert.match(target,/portaria_importacao_20261130/);
 assert.match(target,/rodizio_portas_owner/);
 assert.match(target,/isolated-import:br-plain-recipe-b61kv29s:20261130/);
 assert.match(target,/count\(\*\) FROM neon_auth\."user"\) <> 3/);
 assert.match(target,/count\(\*\) FROM public\.usuarios_auxiliares\) <> 0/);
 assert.match(target,/GROUP BY lower\(btrim\(email\)\) HAVING count\(\*\) <> 1/);
 assert.match(target,/"emailVerified"/);
});
