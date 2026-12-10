import { autenticarRequisicao, createNeonAuthVerifier, type JwtVerifier } from './auth';
import { createNeonDb } from './db';
import { buildCorsHeaders, errorResponse, okResponse } from './http';
import { handleAreaAuxiliarRoute } from './routes/areaAuxiliar';
import { handleAuxiliaresRoute } from './routes/auxiliares';
import { handleRestricoesRoute } from './routes/restricoes';
import { handleRodiziosRoute } from './routes/rodizios';
import type { DbAdapter } from './types';

const UUID_PATH_SEGMENT_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function sanitizarPathParaLog(pathname: string): string {
  return pathname.replace(UUID_PATH_SEGMENT_RE, ':id');
}

export interface WorkerDependencies {
  createDb?: (databaseUrl: string) => DbAdapter;
  createVerifier?: (neonAuthUrl: string) => JwtVerifier;
}

export function createWorkerHandler(deps: WorkerDependencies = {}) {
  const makeDb = deps.createDb ?? createNeonDb;
  const makeVerifier = deps.createVerifier ?? createNeonAuthVerifier;

  return async function handleRequest(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const cors = buildCorsHeaders(request, env.ALLOWED_ORIGINS);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return okResponse({ ok: true, service: 'sistema-escala-portaria-api' }, 200, cors);
    }

    if (!env.DATABASE_URL || !env.NEON_AUTH_URL) {
      console.error(
        JSON.stringify({
          message: 'worker misconfigured',
          hasDatabaseUrl: Boolean(env.DATABASE_URL),
          hasNeonAuthUrl: Boolean(env.NEON_AUTH_URL),
        }),
      );
      return errorResponse('API não configurada corretamente no servidor.', 500, cors);
    }

    const db = makeDb(env.DATABASE_URL);
    const verifier = makeVerifier(env.NEON_AUTH_URL);

    try {
      const auth = await autenticarRequisicao(request, verifier, db);
      if (!auth.ok) {
        return errorResponse(auth.error, auth.status, cors);
      }

      const safePath = sanitizarPathParaLog(url.pathname);
      console.log(
        JSON.stringify({
          message: 'api request',
          method: request.method,
          path: safePath,
          perfil: auth.sessao.perfil?.perfil ?? 'sem_vinculo',
        }),
      );

      const response =
        (await handleAreaAuxiliarRoute(request, url, auth.sessao, db, cors)) ??
        (await handleAuxiliaresRoute(request, url, auth.sessao, db, cors)) ??
        (await handleRestricoesRoute(request, url, auth.sessao, db, cors)) ??
        (await handleRodiziosRoute(request, url, auth.sessao, db, cors));

      if (response) return response;
      return errorResponse('Rota não encontrada.', 404, cors);
    } catch (error) {
      console.error(
        JSON.stringify({
          message: 'api request failed',
          method: request.method,
          path: sanitizarPathParaLog(url.pathname),
          errorName: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
      return errorResponse('Erro interno ao processar requisição.', 500, cors);
    }
  };
}

const defaultHandler = createWorkerHandler();

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return defaultHandler(request, env);
  },
} satisfies ExportedHandler<Env>;
