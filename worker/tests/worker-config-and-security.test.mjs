import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const wranglerText = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
const indexText = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
const authText = readFileSync(new URL('../src/auth.ts', import.meta.url), 'utf8');
const auxiliaresText = readFileSync(new URL('../src/routes/auxiliares.ts', import.meta.url), 'utf8');
const restricoesText = readFileSync(new URL('../src/routes/restricoes.ts', import.meta.url), 'utf8');
const rodiziosText = readFileSync(new URL('../src/routes/rodizios.ts', import.meta.url), 'utf8');

test('wrangler.jsonc enables observability logs, traces, nodejs_compat, and has no hardcoded DATABASE_URL', () => {
  assert.match(wranglerText, /"compatibility_date"\s*:\s*"2026-12-09"/);
  assert.match(wranglerText, /"nodejs_compat"/);
  assert.match(wranglerText, /"observability"\s*:/);
  assert.match(wranglerText, /"traces"\s*:\s*\{[\s\S]*?"enabled"\s*:\s*true/);
  assert.doesNotMatch(wranglerText, /postgres(ql)?:\/\//i);
  assert.doesNotMatch(wranglerText, /"DATABASE_URL"\s*:/);
});

test('Worker validates JWT via JWKS and never falls back to Neon Data API', () => {
  assert.match(authText, /createRemoteJWKSet/);
  assert.match(authText, /jwtVerify/);
  assert.match(authText, /\/\.well-known\/jwks\.json/);
  assert.doesNotMatch(indexText, /apirest/i);
  assert.doesNotMatch(authText, /apirest/i);
});

test('All mutating routes enforce manager role (admin/coordenadora) and atomic transactions for schedules', () => {
  assert.match(auxiliaresText, /method === 'POST'[\s\S]*?exigirGestor/);
  assert.match(auxiliaresText, /method === 'PATCH'[\s\S]*?exigirGestor/);
  assert.match(restricoesText, /method === 'POST'[\s\S]*?exigirGestor/);
  assert.match(restricoesText, /method === 'PATCH'[\s\S]*?exigirGestor/);
  assert.match(restricoesText, /method === 'DELETE'[\s\S]*?exigirGestor/);
  assert.match(rodiziosText, /MAX_ITENS_POR_CHAMADA\s*=\s*500/);
  assert.match(rodiziosText, /db\.transaction\(/);
  assert.match(rodiziosText, /FOR UPDATE/);
  assert.match(rodiziosText, /Não é permitido alterar itens de um rodízio travado/);
});
