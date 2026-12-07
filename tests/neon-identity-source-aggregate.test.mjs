import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql=readFileSync(new URL('../migration/neon/tests/15b_identity_mapping_20261207_AGGREGATE_READONLY.sql',import.meta.url),'utf8');

test('SQL15B enforces private Dec 7 localhost-only restoration and exact fingerprint',()=>{
 assert.match(sql,/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/);
 assert.match(sql,/portaria_restore_20261207/);
 assert.match(sql,/inet_server_addr\(\) IS DISTINCT FROM '127.0.0.1'::inet/);
 assert.match(sql,/inet_server_port\(\) IS DISTINCT FROM 5433/);
 assert.match(sql,/d37e952a2cdd28ad74b48e571a1fd2d6c5e0fab33ad1599fb68c12644cdbf680/);
 assert.match(sql,/ROLLBACK;/);
});

test('SQL15B returns only aggregate results and no identity identifiers',()=>{
 const report=sql.slice(sql.indexOf("WITH ranked AS ("));
 assert.match(report,/source_links/);
 assert.match(report,/proposed_keepers/);
 assert.match(report,/redundant_links/);
 assert.match(report,/duplicate_groups/);
 assert.match(report,/row_number\(\) OVER/);
 assert.match(report,/created_at ASC NULLS LAST, id ASC/);
 assert.doesNotMatch(report,/u\.email|AS email|source_auth_id|source_link_id/);
 assert.doesNotMatch(report,/^\s*(?:INSERT|UPDATE|DELETE|GRANT|REVOKE|CREATE|ALTER|DROP|TRUNCATE)\b/gim);
});
