import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const WORKER_ENTRY = fileURLToPath(new URL('../src/index.ts', import.meta.url));

const USER_ADMIN = '11111111-1111-4111-8111-111111111111';
const USER_AUX = '22222222-2222-4222-8222-222222222222';
const USER_SEM_VINCULO = '33333333-3333-4333-8333-333333333333';
const AUX_PROPRIA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const AUX_OUTRA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const RODIZIO_TRAVADO_POR_STATUS = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const BASE_ENV = {
  DATABASE_URL: 'postgresql://user:pass@example.invalid/db',
  NEON_AUTH_URL: 'https://auth.example.invalid/auth',
  ALLOWED_ORIGINS: 'https://rodizio-portaria-neon-hml.pages.dev,https://*.rodizio-portaria-neon-hml.pages.dev',
};

let tmpDir;
let createWorkerHandler;

test.before(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), 'worker-runtime-test-'));
  const bundleResult = await esbuild.build({
    entryPoints: [WORKER_ENTRY],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  });
  const outFile = join(tmpDir, 'worker-bundle.mjs');
  writeFileSync(outFile, bundleResult.outputFiles[0].text, 'utf8');
  const mod = await import(pathToFileURL(outFile).href);
  createWorkerHandler = mod.createWorkerHandler;
});

test.after(() => {
  if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
});

function criarHandlerComMock(queryImpl) {
  const queries = [];
  const db = {
    async query(sql, params = []) {
      queries.push({ sql, params });
      return queryImpl(sql, params);
    },
    async transaction(fn) {
      return fn({
        async query(sql, params = []) {
          queries.push({ sql, params });
          return queryImpl(sql, params);
        },
      });
    },
  };

  const verifier = {
    async verifyToken(token) {
      if (token === 'token-admin') return { sub: USER_ADMIN };
      if (token === 'token-aux') return { sub: USER_AUX };
      if (token === 'token-sem-vinculo') return { sub: USER_SEM_VINCULO };
      throw new Error('invalid token');
    },
  };

  const handler = createWorkerHandler({
    createDb: () => db,
    createVerifier: () => verifier,
  });

  return { handler, queries };
}

function perfilMockPorSql(sql, params) {
  if (/FROM public\.usuarios_auxiliares/i.test(sql)) {
    if (params[0] === USER_ADMIN) {
      return [{ id: 'p1', user_id: USER_ADMIN, auxiliar_id: null, perfil: 'admin', created_at: '2026-01-01T00:00:00Z' }];
    }
    if (params[0] === USER_AUX) {
      return [{ id: 'p2', user_id: USER_AUX, auxiliar_id: AUX_PROPRIA, perfil: 'auxiliar', created_at: '2026-01-01T00:00:00Z' }];
    }
    return [];
  }
  return null;
}

test('GET /api/health responds 200 without auth and enforces CORS allowlist', async () => {
  const { handler } = criarHandlerComMock(() => []);

  const okRes = await handler(
    new Request('https://api.example.invalid/api/health', {
      headers: { Origin: 'https://rodizio-portaria-neon-hml.pages.dev' },
    }),
    BASE_ENV,
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('Access-Control-Allow-Origin'), 'https://rodizio-portaria-neon-hml.pages.dev');

  const previewRes = await handler(
    new Request('https://api.example.invalid/api/health', {
      headers: { Origin: 'https://abc123.rodizio-portaria-neon-hml.pages.dev' },
    }),
    BASE_ENV,
  );
  assert.equal(previewRes.headers.get('Access-Control-Allow-Origin'), 'https://abc123.rodizio-portaria-neon-hml.pages.dev');

  const blockedRes = await handler(
    new Request('https://api.example.invalid/api/health', {
      headers: { Origin: 'https://evil.example.com' },
    }),
    BASE_ENV,
  );
  assert.equal(blockedRes.headers.get('Access-Control-Allow-Origin'), null);
});

test('Rejects missing/invalid JWT with 401 and unlinked user with generic 403 (no table name)', async () => {
  const { handler } = criarHandlerComMock((sql, params) => perfilMockPorSql(sql, params) ?? []);

  const noToken = await handler(new Request('https://api.example.invalid/api/auxiliares'), BASE_ENV);
  assert.equal(noToken.status, 401);

  const badToken = await handler(
    new Request('https://api.example.invalid/api/auxiliares', {
      headers: { Authorization: 'Bearer token-invalido' },
    }),
    BASE_ENV,
  );
  assert.equal(badToken.status, 401);

  const unlinked = await handler(
    new Request('https://api.example.invalid/api/auxiliares', {
      headers: { Authorization: 'Bearer token-sem-vinculo' },
    }),
    BASE_ENV,
  );
  assert.equal(unlinked.status, 403);
  const body = await unlinked.json();
  assert.doesNotMatch(body.error, /usuarios_auxiliares/i);
});

test('Auxiliar profile cannot read PII/inactives on /api/auxiliares, another auxiliar by ID, or full locked history', async () => {
  const { handler, queries } = criarHandlerComMock((sql, params) => {
    const perfil = perfilMockPorSql(sql, params);
    if (perfil !== null) return perfil;
    if (/FROM public\.auxiliares/i.test(sql)) {
      return [{ id: AUX_PROPRIA, nome: 'Auxiliar A', ativa: true }];
    }
    return [];
  });

  // 1. GET /api/auxiliares?incluirInativas=true como auxiliar -> consulta somente id, nome, ativa e ativa = true
  const listRes = await handler(
    new Request('https://api.example.invalid/api/auxiliares?incluirInativas=true', {
      headers: { Authorization: 'Bearer token-aux' },
    }),
    BASE_ENV,
  );
  assert.equal(listRes.status, 200);
  const auxSql = queries.find((q) => /FROM public\.auxiliares/i.test(q.sql))?.sql ?? '';
  assert.doesNotMatch(auxSql, /telefone|email|observacoes/i);
  assert.match(auxSql, /WHERE ativa = true/i);

  // 2. GET /api/auxiliares/:outroId como auxiliar -> 403
  const otherRes = await handler(
    new Request(`https://api.example.invalid/api/auxiliares/${AUX_OUTRA}`, {
      headers: { Authorization: 'Bearer token-aux' },
    }),
    BASE_ENV,
  );
  assert.equal(otherRes.status, 403);

  // 3. GET /api/auxiliares/:proprioId como auxiliar -> 200
  const selfRes = await handler(
    new Request(`https://api.example.invalid/api/auxiliares/${AUX_PROPRIA}`, {
      headers: { Authorization: 'Bearer token-aux' },
    }),
    BASE_ENV,
  );
  assert.equal(selfRes.status, 200);

  // 4. GET /api/rodizios/historico-travado-com-itens como auxiliar -> 403
  const histRes = await handler(
    new Request('https://api.example.invalid/api/rodizios/historico-travado-com-itens', {
      headers: { Authorization: 'Bearer token-aux' },
    }),
    BASE_ENV,
  );
  assert.equal(histRes.status, 403);
});

test('Locked rodizio (even when travado=false but status=travado) returns 409 on PUT itens, publish, cancel, and DELETE', async () => {
  const { handler } = criarHandlerComMock((sql, params) => {
    const perfil = perfilMockPorSql(sql, params);
    if (perfil !== null) return perfil;
    if (/FROM public\.rodizios WHERE id = \$1 FOR UPDATE/i.test(sql)) {
      return [{ id: RODIZIO_TRAVADO_POR_STATUS, travado: false, status: 'travado' }];
    }
    return [];
  });

  const putItens = await handler(
    new Request(`https://api.example.invalid/api/rodizios/${RODIZIO_TRAVADO_POR_STATUS}/itens`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer token-admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itens: [] }),
    }),
    BASE_ENV,
  );
  assert.equal(putItens.status, 409);

  const publicar = await handler(
    new Request(`https://api.example.invalid/api/rodizios/${RODIZIO_TRAVADO_POR_STATUS}/publicar`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-admin' },
    }),
    BASE_ENV,
  );
  assert.equal(publicar.status, 409);

  const cancelar = await handler(
    new Request(`https://api.example.invalid/api/rodizios/${RODIZIO_TRAVADO_POR_STATUS}/cancelar`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-admin' },
    }),
    BASE_ENV,
  );
  assert.equal(cancelar.status, 409);

  const deletar = await handler(
    new Request(`https://api.example.invalid/api/rodizios/${RODIZIO_TRAVADO_POR_STATUS}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-admin' },
    }),
    BASE_ENV,
  );
  assert.equal(deletar.status, 409);
});

test('POST /api/rodizios/historico-realizado acquires advisory lock and returns 409 on existing locked month', async () => {
  const { handler, queries } = criarHandlerComMock((sql, params) => {
    const perfil = perfilMockPorSql(sql, params);
    if (perfil !== null) return perfil;
    if (/pg_advisory_xact_lock/i.test(sql)) return [];
    if (/FROM public\.rodizios WHERE titulo = \$1/i.test(sql)) {
      return [{ id: RODIZIO_TRAVADO_POR_STATUS }];
    }
    return [];
  });

  const res = await handler(
    new Request('https://api.example.invalid/api/rodizios/historico-realizado', {
      method: 'POST',
      headers: { Authorization: 'Bearer token-admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mesAno: '12/2026',
        itens: [{ data: '2026-12-01', porta: 'Entrada', auxiliar_id: AUX_PROPRIA }],
      }),
    }),
    BASE_ENV,
  );
  assert.equal(res.status, 409);
  assert.ok(queries.some((q) => /pg_advisory_xact_lock/i.test(q.sql)));
});

test('Rejects oversized multibyte JSON payload without Content-Length with HTTP 413', async () => {
  const { handler } = criarHandlerComMock((sql, params) => perfilMockPorSql(sql, params) ?? []);

  // Cada emoji ocupa 4 bytes em UTF-8; 70_000 emojis = 280 KB (> 256 KB) mesmo sem Content-Length.
  const hugeText = '🔒'.repeat(70_000);
  const payload = JSON.stringify({ nome: hugeText });
  const encoded = new TextEncoder().encode(payload);
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoded);
      controller.close();
    },
  });

  const req = new Request('https://api.example.invalid/api/auxiliares', {
    method: 'POST',
    headers: { Authorization: 'Bearer token-admin', 'Content-Type': 'application/json' },
    body: stream,
    duplex: 'half',
  });

  const res = await handler(req, BASE_ENV);
  assert.equal(res.status, 413);
});

test('Auxiliar cannot bypass locked history via /api/rodizios/:id, /historico-travado, or read phone numbers on published schedules', async () => {
  const RODIZIO_PUBLICADO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const { handler, queries } = criarHandlerComMock((sql, params) => {
    const perfil = perfilMockPorSql(sql, params);
    if (perfil !== null) return perfil;
    if (/FROM public\.rodizios WHERE id = \$1 LIMIT 1/i.test(sql)) {
      if (params[0] === RODIZIO_TRAVADO_POR_STATUS) {
        return [{ id: RODIZIO_TRAVADO_POR_STATUS, titulo: 'Dez/2026', status: 'travado', travado: true }];
      }
      if (params[0] === RODIZIO_PUBLICADO) {
        return [{ id: RODIZIO_PUBLICADO, titulo: 'Jan/2027', status: 'publicado', travado: false }];
      }
    }
    if (/FROM public\.rodizio_itens/i.test(sql)) {
      return [{ id: 'i1', rodizio_id: RODIZIO_PUBLICADO, data: '2027-01-03', porta: 'Entrada', auxiliar: { id: AUX_PROPRIA, nome: 'Auxiliar A' } }];
    }
    return [];
  });

  // 1. GET /api/rodizios/historico-travado como auxiliar -> 403
  const histList = await handler(
    new Request('https://api.example.invalid/api/rodizios/historico-travado', {
      headers: { Authorization: 'Bearer token-aux' },
    }),
    BASE_ENV,
  );
  assert.equal(histList.status, 403);

  // 2. GET /api/rodizios/:travadoId como auxiliar -> 403
  const lockedDetail = await handler(
    new Request(`https://api.example.invalid/api/rodizios/${RODIZIO_TRAVADO_POR_STATUS}`, {
      headers: { Authorization: 'Bearer token-aux' },
    }),
    BASE_ENV,
  );
  assert.equal(lockedDetail.status, 403);

  // 3. GET /api/rodizios/:publicadoId como auxiliar -> 200 sem coluna telefone na query SQL
  const pubDetail = await handler(
    new Request(`https://api.example.invalid/api/rodizios/${RODIZIO_PUBLICADO}`, {
      headers: { Authorization: 'Bearer token-aux' },
    }),
    BASE_ENV,
  );
  assert.equal(pubDetail.status, 200);
  const itensSql = queries.find((q) => /FROM public\.rodizio_itens/i.test(q.sql))?.sql ?? '';
  assert.doesNotMatch(itensSql, /telefone/i);
});
