import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workerApiText = readFileSync(new URL('../src/lib/workerApi.ts', import.meta.url), 'utf8');
const neonAuthOnlyText = readFileSync(new URL('../src/lib/neonAuthOnly.ts', import.meta.url), 'utf8');

test('Frontend Worker client uses Neon Auth JWT and never references Neon Data API', () => {
  assert.match(workerApiText, /VITE_WORKER_API_URL/);
  assert.match(workerApiText, /Authorization:\s*`Bearer \$\{token\}`/);
  assert.doesNotMatch(workerApiText, /apirest/i);
  assert.doesNotMatch(neonAuthOnlyText, /apirest/i);
  assert.match(neonAuthOnlyText, /VITE_NEON_AUTH_URL/);
});
