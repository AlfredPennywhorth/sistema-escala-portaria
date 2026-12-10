import { ehGestor, exigirVinculo } from '../auth';
import { errorResponse, isValidUuid, okResponse } from '../http';
import type { DbAdapter, SessaoAutenticada } from '../types';

function resolverAuxiliarId(
  url: URL,
  sessao: SessaoAutenticada,
): { ok: true; auxiliarId: string | null } | { ok: false; status: number; error: string } {
  const vinculo = exigirVinculo(sessao);
  if (!vinculo.ok) return vinculo;

  const queryAuxiliarId = url.searchParams.get('auxiliarId');
  if (queryAuxiliarId) {
    if (!isValidUuid(queryAuxiliarId)) {
      return { ok: false, status: 400, error: 'auxiliarId inválido.' };
    }
    if (!ehGestor(vinculo.perfil.perfil) && queryAuxiliarId !== vinculo.perfil.auxiliar_id) {
      return { ok: false, status: 403, error: 'Acesso negado a escalas de outra auxiliar.' };
    }
    return { ok: true, auxiliarId: queryAuxiliarId };
  }

  return { ok: true, auxiliarId: vinculo.perfil.auxiliar_id };
}

export async function handleAreaAuxiliarRoute(
  request: Request,
  url: URL,
  sessao: SessaoAutenticada,
  db: DbAdapter,
  cors: Headers,
): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/me' && method === 'GET') {
    let auxiliar = null;
    if (sessao.perfil?.auxiliar_id) {
      const auxRows = await db.query(
        `SELECT id, nome, telefone, email, ativa, observacoes, created_at
         FROM public.auxiliares
         WHERE id = $1
         LIMIT 1`,
        [sessao.perfil.auxiliar_id],
      );
      auxiliar = auxRows[0] ?? null;
    }

    return okResponse(
      {
        userId: sessao.userId,
        perfil: sessao.perfil,
        auxiliar,
      },
      200,
      cors,
    );
  }

  if (path === '/api/area-auxiliar/escalas' && method === 'GET') {
    const resolved = resolverAuxiliarId(url, sessao);
    if (!resolved.ok) return errorResponse(resolved.error, resolved.status, cors);
    if (!resolved.auxiliarId) return okResponse([], 200, cors);

    const rows = await db.query(
      `SELECT DISTINCT r.id, r.titulo, r.data_inicio::text AS data_inicio, r.data_fim::text AS data_fim,
              r.status, r.travado, r.travado_em, r.observacoes, r.created_at
       FROM public.rodizios r
       INNER JOIN public.rodizio_itens ri ON ri.rodizio_id = r.id
       WHERE (r.status IN ('publicado', 'travado') OR r.travado = true)
         AND ri.auxiliar_id = $1
       ORDER BY r.data_inicio DESC`,
      [resolved.auxiliarId],
    );

    return okResponse(rows, 200, cors);
  }

  if (path === '/api/area-auxiliar/proxima-escala' && method === 'GET') {
    const resolved = resolverAuxiliarId(url, sessao);
    if (!resolved.ok) return errorResponse(resolved.error, resolved.status, cors);
    if (!resolved.auxiliarId) return okResponse(null, 200, cors);

    const hoje = new Date().toISOString().split('T')[0];
    const rows = await db.query(
      `SELECT ri.id, ri.rodizio_id, ri.data::text AS data, ri.porta, ri.periodo,
              ri.auxiliar_id, ri.observacoes, ri.created_at,
              r.titulo AS rodizio_titulo
       FROM public.rodizio_itens ri
       INNER JOIN public.rodizios r ON r.id = ri.rodizio_id
       WHERE ri.auxiliar_id = $1
         AND ri.data >= $2::date
         AND (r.status IN ('publicado', 'travado') OR r.travado = true)
       ORDER BY ri.data ASC
       LIMIT 1`,
      [resolved.auxiliarId, hoje],
    );

    return okResponse(rows[0] ?? null, 200, cors);
  }

  if (path === '/api/area-auxiliar/minhas-escalas' && method === 'GET') {
    const resolved = resolverAuxiliarId(url, sessao);
    if (!resolved.ok) return errorResponse(resolved.error, resolved.status, cors);
    if (!resolved.auxiliarId) return okResponse([], 200, cors);

    const hoje = new Date().toISOString().split('T')[0];
    const rows = await db.query(
      `SELECT ri.id, ri.rodizio_id, ri.data::text AS data, ri.porta, ri.periodo,
              ri.auxiliar_id, ri.observacoes, ri.created_at,
              json_build_object(
                'id', r.id,
                'titulo', r.titulo,
                'data_inicio', r.data_inicio::text,
                'data_fim', r.data_fim::text,
                'status', r.status,
                'travado', r.travado
              ) AS rodizios
       FROM public.rodizio_itens ri
       INNER JOIN public.rodizios r ON r.id = ri.rodizio_id
       WHERE ri.auxiliar_id = $1
         AND ri.data >= $2::date
         AND (r.status IN ('publicado', 'travado') OR r.travado = true)
       ORDER BY ri.data ASC`,
      [resolved.auxiliarId, hoje],
    );

    return okResponse(rows, 200, cors);
  }

  if (path === '/api/area-auxiliar/minhas-datas' && method === 'GET') {
    const resolved = resolverAuxiliarId(url, sessao);
    if (!resolved.ok) return errorResponse(resolved.error, resolved.status, cors);
    if (!resolved.auxiliarId) return okResponse([], 200, cors);

    const rows = await db.query(
      `SELECT ri.id, ri.rodizio_id, ri.data::text AS data, ri.porta, ri.periodo,
              ri.auxiliar_id, ri.observacoes, ri.created_at,
              json_build_object(
                'titulo', r.titulo,
                'status', r.status,
                'travado', r.travado
              ) AS rodizios
       FROM public.rodizio_itens ri
       INNER JOIN public.rodizios r ON r.id = ri.rodizio_id
       WHERE ri.auxiliar_id = $1
         AND (r.status IN ('publicado', 'travado') OR r.travado = true)
       ORDER BY ri.data ASC`,
      [resolved.auxiliarId],
    );

    return okResponse(rows, 200, cors);
  }

  const completaMatch = /^\/api\/area-auxiliar\/escala-completa\/([^/]+)$/.exec(path);
  if (completaMatch && method === 'GET') {
    const vinculo = exigirVinculo(sessao);
    if (!vinculo.ok) return errorResponse(vinculo.error, vinculo.status, cors);

    const rodizioId = completaMatch[1];
    if (!isValidUuid(rodizioId)) {
      return errorResponse('Identificador de rodízio inválido.', 400, cors);
    }

    const rodizioRows = await db.query<{ status: string; travado: boolean }>(
      `SELECT status, travado FROM public.rodizios WHERE id = $1 LIMIT 1`,
      [rodizioId],
    );
    if (rodizioRows.length === 0) {
      return errorResponse('Rodízio não encontrado.', 404, cors);
    }
    const r = rodizioRows[0];
    if (!ehGestor(vinculo.perfil.perfil) && r.status !== 'publicado' && r.status !== 'travado' && !r.travado) {
      return errorResponse('Escala não publicada.', 403, cors);
    }

    const rows = await db.query(
      `SELECT ri.id, ri.rodizio_id, ri.data::text AS data, ri.porta, ri.periodo,
              ri.auxiliar_id, ri.observacoes, ri.created_at,
              CASE WHEN a.id IS NOT NULL THEN json_build_object('nome', a.nome) ELSE NULL END AS auxiliares
       FROM public.rodizio_itens ri
       LEFT JOIN public.auxiliares a ON a.id = ri.auxiliar_id
       WHERE ri.rodizio_id = $1
       ORDER BY ri.data ASC`,
      [rodizioId],
    );

    return okResponse(rows, 200, cors);
  }

  return null;
}
