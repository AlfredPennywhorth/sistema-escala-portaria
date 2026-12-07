import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const build = readFileSync(new URL('../scripts/build-cloudflare-homologacao.mjs', import.meta.url), 'utf8');

test('identity preview routes only to Neon Auth screen before legacy RPC handling', () => {
  const flag = app.indexOf("if (import.meta.env.VITE_NEON_IDENTITY_PREVIEW === 'true')");
  const identityOnly = app.indexOf('return <NeonAuthHomologacao />;', flag);
  const legacyRpc = app.indexOf("get('rpc-branch-test')");
  assert.ok(flag >= 0, 'Identity preview guard must exist');
  assert.ok(identityOnly > flag && identityOnly < legacyRpc, 'Identity preview must return before legacy RPC route');
  assert.ok(legacyRpc > 0, 'Existing legacy route stays available for prior HML previews');
});

test('identity preview flag is restricted to the approved isolated branch', () => {
  assert.match(build, /const identityPreview = branch === identityPreviewBranch;/);
  assert.match(build, /VITE_NEON_IDENTITY_PREVIEW: identityPreview \? 'true' : 'false'/);
  assert.match(build, /VITE_NEON_SQL06_ENABLED: 'false'/);
  assert.match(build, /portaria_importacao_20261130\/auth/);
  assert.match(build, /portaria_importacao_20261130\/rest\/v1/);
});
