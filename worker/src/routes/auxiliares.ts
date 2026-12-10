import { ehGestor, exigirGestor, exigirVinculo } from '../auth';
import { errorResponse, isValidUuid, okResponse, parseJsonBody } from '../http';
import type { DbAdapter, SessaoAutenticada } from '../types';

export async function handleAuxiliaresRoute(
  request: Request,
  url: URL,
  sessao: SessaoAutenticada,
  db: DbAdapter,
  cors: Headers,
): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/auxiliares' && method === 'GET') {
    const vinculo = exigirVinculo(sessao);
    if (!vinculo.ok) return errorResponse(vinculo.error, vinculo.status, cors);

    if (!ehGestor(vinculo.perfil.perfil)) {
      // Perfil não-gestor recebe apenas identificação mínima de auxiliares ativas (sem dados de contato/PII).
      const rows = await db.query(
        `SELECT id, nome, ativa
         FROM public.auxiliares
         WHERE ativa = true
         ORDER BY nome ASC`,
      );
      return okResponse(rows, 200, cors);
    }

    const incluirInativas = url.searchParams.get('incluirInativas') === 'true';
    const rows = incluirInativas
      ? await db.query(
          `SELECT id, nome, telefone, email, ativa, observacoes, created_at
           FROM public.auxiliares
           ORDER BY nome ASC`,
        )
      : await db.query(
          `SELECT id, nome, telefone, email, ativa, observacoes, created_at
           FROM public.auxiliares
           WHERE ativa = true
           ORDER BY nome ASC`,
        );

    return okResponse(rows, 200, cors);
  }

  if (path === '/api/auxiliares' && method === 'POST') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const parsed = await parseJsonBody<Record<string, unknown>>(request);
    if (!parsed.ok) return errorResponse(parsed.error, parsed.status, cors);

    const nome = typeof parsed.data.nome === 'string' ? parsed.data.nome.trim() : '';
    if (!nome) return errorResponse('Nome é obrigatório', 400, cors);

    const telefone = typeof parsed.data.telefone === 'string' ? parsed.data.telefone.trim() || null : null;
    const email = typeof parsed.data.email === 'string' ? parsed.data.email.trim() || null : null;
    const observacoes = typeof parsed.data.observacoes === 'string' ? parsed.data.observacoes.trim() || null : null;

    const rows = await db.query(
      `INSERT INTO public.auxiliares (nome, telefone, email, observacoes)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nome, telefone, email, ativa, observacoes, created_at`,
      [nome, telefone, email, observacoes],
    );

    return okResponse(rows[0], 201, cors);
  }

  const idMatch = /^\/api\/auxiliares\/([^/]+)$/.exec(path);
  if (!idMatch) return null;

  const id = idMatch[1];
  if (!isValidUuid(id)) {
    return errorResponse('Identificador de auxiliar inválido.', 400, cors);
  }

  if (method === 'GET') {
    const vinculo = exigirVinculo(sessao);
    if (!vinculo.ok) return errorResponse(vinculo.error, vinculo.status, cors);

    if (!ehGestor(vinculo.perfil.perfil) && vinculo.perfil.auxiliar_id !== id) {
      return errorResponse('Acesso negado aos dados de outra auxiliar.', 403, cors);
    }

    const rows = await db.query(
      `SELECT id, nome, telefone, email, ativa, observacoes, created_at
       FROM public.auxiliares
       WHERE id = $1
       LIMIT 1`,
      [id],
    );

    if (rows.length === 0) return errorResponse('Auxiliar não encontrada.', 404, cors);
    return okResponse(rows[0], 200, cors);
  }

  if (method === 'PATCH') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const parsed = await parseJsonBody<Record<string, unknown>>(request);
    if (!parsed.ok) return errorResponse(parsed.error, parsed.status, cors);

    const sets: string[] = [];
    const params: unknown[] = [];

    if (parsed.data.nome !== undefined) {
      const nome = typeof parsed.data.nome === 'string' ? parsed.data.nome.trim() : '';
      if (!nome) return errorResponse('Nome não pode ser vazio', 400, cors);
      params.push(nome);
      sets.push(`nome = $${params.length}`);
    }

    if (parsed.data.telefone !== undefined) {
      params.push(typeof parsed.data.telefone === 'string' ? parsed.data.telefone.trim() || null : null);
      sets.push(`telefone = $${params.length}`);
    }

    if (parsed.data.email !== undefined) {
      params.push(typeof parsed.data.email === 'string' ? parsed.data.email.trim() || null : null);
      sets.push(`email = $${params.length}`);
    }

    if (parsed.data.observacoes !== undefined) {
      params.push(typeof parsed.data.observacoes === 'string' ? parsed.data.observacoes.trim() || null : null);
      sets.push(`observacoes = $${params.length}`);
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
      `UPDATE public.auxiliares
       SET ${sets.join(', ')}
       WHERE id = $${params.length}
       RETURNING id, nome, telefone, email, ativa, observacoes, created_at`,
      params,
    );

    if (rows.length === 0) return errorResponse('Auxiliar não encontrada.', 404, cors);
    return okResponse(rows[0], 200, cors);
  }

  return null;
}
