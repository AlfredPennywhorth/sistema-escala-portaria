import { ehGestor, exigirGestor, exigirVinculo } from '../auth';
import { errorResponse, isValidIsoDate, isValidUuid, okResponse, parseJsonBody } from '../http';
import type { DbAdapter, SessaoAutenticada } from '../types';

const TIPOS_VALIDOS = new Set(['indisponivel', 'preferencia', 'evitar', 'observacao']);

export async function handleRestricoesRoute(
  request: Request,
  url: URL,
  sessao: SessaoAutenticada,
  db: DbAdapter,
  cors: Headers,
): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/restricoes' && method === 'GET') {
    const vinculo = exigirVinculo(sessao);
    if (!vinculo.ok) return errorResponse(vinculo.error, vinculo.status, cors);

    const conditions: string[] = [];
    const params: unknown[] = [];

    const auxiliarIdParam = url.searchParams.get('auxiliarId');
    if (!ehGestor(vinculo.perfil.perfil)) {
      if (!vinculo.perfil.auxiliar_id) {
        return okResponse([], 200, cors);
      }
      params.push(vinculo.perfil.auxiliar_id);
      conditions.push(`auxiliar_id = $${params.length}`);
    } else if (auxiliarIdParam) {
      if (!isValidUuid(auxiliarIdParam)) {
        return errorResponse('auxiliarId inválido.', 400, cors);
      }
      params.push(auxiliarIdParam);
      conditions.push(`auxiliar_id = $${params.length}`);
    }

    const dataInicio = url.searchParams.get('dataInicio');
    if (dataInicio) {
      if (!isValidIsoDate(dataInicio)) {
        return errorResponse('dataInicio inválida (esperado YYYY-MM-DD).', 400, cors);
      }
      params.push(dataInicio);
      conditions.push(`(data >= $${params.length}::date OR (data IS NULL AND dia_semana IS NOT NULL))`);
    }

    const diaSemanaRaw = url.searchParams.get('diaSemana');
    if (diaSemanaRaw !== null && diaSemanaRaw !== '') {
      const diaSemana = Number(diaSemanaRaw);
      if (!Number.isInteger(diaSemana) || diaSemana < 0 || diaSemana > 6) {
        return errorResponse('diaSemana inválido (esperado 0 a 6).', 400, cors);
      }
      params.push(diaSemana);
      conditions.push(`dia_semana = $${params.length}`);
    }

    const porta = url.searchParams.get('porta');
    if (porta) {
      params.push(porta);
      conditions.push(`porta = $${params.length}`);
    }

    const incluirInativas = url.searchParams.get('incluirInativas') === 'true';
    if (!incluirInativas) {
      conditions.push('ativa = true');
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await db.query(
      `SELECT id, auxiliar_id, data::text AS data, dia_semana, porta, motivo, tipo, ativa, created_at
       FROM public.restricoes_auxiliares
       ${where}
       ORDER BY created_at ASC`,
      params,
    );

    return okResponse(rows, 200, cors);
  }

  if (path === '/api/restricoes' && method === 'POST') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const parsed = await parseJsonBody<Record<string, unknown>>(request);
    if (!parsed.ok) return errorResponse(parsed.error, parsed.status, cors);

    const auxiliarId = parsed.data.auxiliar_id;
    if (!isValidUuid(auxiliarId)) {
      return errorResponse('Auxiliar é obrigatória', 400, cors);
    }

    const data = parsed.data.data ? String(parsed.data.data) : null;
    if (data && !isValidIsoDate(data)) {
      return errorResponse('Data inválida (esperado YYYY-MM-DD).', 400, cors);
    }

    const diaSemana =
      parsed.data.dia_semana === undefined || parsed.data.dia_semana === null
        ? null
        : Number(parsed.data.dia_semana);
    if (diaSemana !== null && (!Number.isInteger(diaSemana) || diaSemana < 0 || diaSemana > 6)) {
      return errorResponse('dia_semana inválido (esperado 0 a 6).', 400, cors);
    }

    const porta = typeof parsed.data.porta === 'string' && parsed.data.porta.trim()
      ? parsed.data.porta.trim()
      : null;

    if (!data && diaSemana === null && !porta) {
      return errorResponse('Informe a data, o dia da semana ou a porta para a restrição', 400, cors);
    }

    const tipo = typeof parsed.data.tipo === 'string' ? parsed.data.tipo : 'indisponivel';
    if (!TIPOS_VALIDOS.has(tipo)) {
      return errorResponse('Tipo de restrição inválido.', 400, cors);
    }

    const motivo = typeof parsed.data.motivo === 'string' ? parsed.data.motivo.trim() || null : null;
    const ativa = parsed.data.ativa !== false;

    const rows = await db.query(
      `INSERT INTO public.restricoes_auxiliares (auxiliar_id, data, dia_semana, porta, tipo, motivo, ativa)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7)
       RETURNING id, auxiliar_id, data::text AS data, dia_semana, porta, motivo, tipo, ativa, created_at`,
      [auxiliarId, data, diaSemana, porta, tipo, motivo, ativa],
    );

    return okResponse(rows[0], 201, cors);
  }

  const idMatch = /^\/api\/restricoes\/([^/]+)$/.exec(path);
  if (!idMatch) return null;

  const id = idMatch[1];
  if (!isValidUuid(id)) {
    return errorResponse('Identificador de restrição inválido.', 400, cors);
  }

  if (method === 'PATCH') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const parsed = await parseJsonBody<Record<string, unknown>>(request);
    if (!parsed.ok) return errorResponse(parsed.error, parsed.status, cors);

    const sets: string[] = [];
    const params: unknown[] = [];

    if (parsed.data.auxiliar_id !== undefined) {
      if (!isValidUuid(parsed.data.auxiliar_id)) {
        return errorResponse('auxiliar_id inválido.', 400, cors);
      }
      params.push(parsed.data.auxiliar_id);
      sets.push(`auxiliar_id = $${params.length}`);
    }

    if (parsed.data.data !== undefined) {
      const val = parsed.data.data ? String(parsed.data.data) : null;
      if (val && !isValidIsoDate(val)) {
        return errorResponse('Data inválida (esperado YYYY-MM-DD).', 400, cors);
      }
      params.push(val);
      sets.push(`data = $${params.length}::date`);
    }

    if (parsed.data.dia_semana !== undefined) {
      const val = parsed.data.dia_semana === null ? null : Number(parsed.data.dia_semana);
      if (val !== null && (!Number.isInteger(val) || val < 0 || val > 6)) {
        return errorResponse('dia_semana inválido.', 400, cors);
      }
      params.push(val);
      sets.push(`dia_semana = $${params.length}`);
    }

    if (parsed.data.porta !== undefined) {
      params.push(typeof parsed.data.porta === 'string' ? parsed.data.porta.trim() || null : null);
      sets.push(`porta = $${params.length}`);
    }

    if (parsed.data.tipo !== undefined) {
      if (typeof parsed.data.tipo !== 'string' || !TIPOS_VALIDOS.has(parsed.data.tipo)) {
        return errorResponse('Tipo de restrição inválido.', 400, cors);
      }
      params.push(parsed.data.tipo);
      sets.push(`tipo = $${params.length}`);
    }

    if (parsed.data.motivo !== undefined) {
      params.push(typeof parsed.data.motivo === 'string' ? parsed.data.motivo.trim() || null : null);
      sets.push(`motivo = $${params.length}`);
    }

    if (parsed.data.ativa !== undefined) {
      if (typeof parsed.data.ativa !== 'boolean') {
        return errorResponse('Campo ativa deve ser booleano.', 400, cors);
      }
      params.push(parsed.data.ativa);
      sets.push(`ativa = $${params.length}`);
    }

    if (sets.length === 0) {
      return errorResponse('Nenhum campo válido informado para atualização.', 400, cors);
    }

    params.push(id);
    const rows = await db.query(
      `UPDATE public.restricoes_auxiliares
       SET ${sets.join(', ')}
       WHERE id = $${params.length}
       RETURNING id, auxiliar_id, data::text AS data, dia_semana, porta, motivo, tipo, ativa, created_at`,
      params,
    );

    if (rows.length === 0) return errorResponse('Restrição não encontrada.', 404, cors);
    return okResponse(rows[0], 200, cors);
  }

  if (method === 'DELETE') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const rows = await db.query(
      `DELETE FROM public.restricoes_auxiliares WHERE id = $1 RETURNING id`,
      [id],
    );

    if (rows.length === 0) return errorResponse('Restrição não encontrada.', 404, cors);
    return okResponse(null, 200, cors);
  }

  return null;
}
