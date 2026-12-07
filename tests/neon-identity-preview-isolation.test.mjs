import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const build = readFileSync(new URL('../scripts/build-cloudflare-homologacao.mjs', import.meta.url), 'utf8');
const authPage = readFileSync(new URL('../src/components/NeonAuthHomologacao.tsx', import.meta.url), 'utf8');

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

test('identity-only screen excludes legacy navigation and data mutation probes', () => {
  assert.match(authPage, /const identityOnly = import\.meta\.env\.VITE_NEON_IDENTITY_PREVIEW === 'true'/);
  const legacyLinks = authPage.indexOf('Abrir prévia operacional Neon');
  const legacyLinkGuard = authPage.lastIndexOf('!identityOnly', legacyLinks);
  assert.ok(legacyLinkGuard >= 0, 'Legacy links must have preview-only exclusion');

  const writeStart = authPage.indexOf('const retorno = await verificarEscritaRestricoesNeon()');
  const writeEnd = authPage.indexOf('Testar proteção de escala travada (Admin HML)');
  const writeGuard = authPage.lastIndexOf('!identityOnly', writeStart);
  assert.ok(writeGuard >= 0 && writeGuard < writeStart, 'Write probes must have preview-only exclusion');
  assert.ok(writeStart < writeEnd, 'All three legacy write probes must remain in gated section');
  assert.match(authPage.slice(writeEnd), /<\/button>\s*<\/\>}\s*<button/, 'Write probes must close before safe logout');
});
