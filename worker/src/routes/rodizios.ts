import { ehGestor, exigirGestor, exigirVinculo } from '../auth';
import { errorResponse, isValidIsoDate, isValidUuid, okResponse, parseJsonBody } from '../http';
import type { DbAdapter, SessaoAutenticada } from '../types';

const MAX_ITENS_POR_CHAMADA = 500;

interface RodizioRow {
  id: string;
  titulo: string;
  data_inicio: string;
  data_fim: string;
  status: string;
  travado: boolean;
  travado_em: string | null;
  observacoes: string | null;
  created_at: string;
  [key: string]: unknown;
}

interface RodizioItemComAuxiliarRow {
  id: string;
  rodizio_id: string;
  data: string;
  porta: string;
  periodo: string | null;
  auxiliar_id: string | null;
  observacoes: string | null;
  created_at: string;
  auxiliar: { id: string; nome: string; telefone: string | null } | null;
  [key: string]: unknown;
}

const RODIZIO_COLS = `id, titulo, data_inicio::text AS data_inicio, data_fim::text AS data_fim,
  status, travado, travado_em, observacoes, created_at`;

async function buscarItensComAuxiliar(
  db: DbAdapter,
  rodizioId: string,
  incluirTelefone: boolean,
): Promise<RodizioItemComAuxiliarRow[]> {
  const auxJson = incluirTelefone
    ? `json_build_object('id', a.id, 'nome', a.nome, 'telefone', a.telefone)`
    : `json_build_object('id', a.id, 'nome', a.nome)`;
  return db.query<RodizioItemComAuxiliarRow>(
    `SELECT ri.id, ri.rodizio_id, ri.data::text AS data, ri.porta, ri.periodo,
            ri.auxiliar_id, ri.observacoes, ri.created_at,
            CASE WHEN a.id IS NOT NULL THEN
              ${auxJson}
            ELSE NULL END AS auxiliar
     FROM public.rodizio_itens ri
     LEFT JOIN public.auxiliares a ON a.id = ri.auxiliar_id
     WHERE ri.rodizio_id = $1
     ORDER BY ri.data ASC`,
    [rodizioId],
  );
}

function parseAnoMes(url: URL): { ok: true; ano: number; mes: number } | { ok: false; error: string } {
  const ano = Number(url.searchParams.get('ano'));
  const mes = Number(url.searchParams.get('mes'));
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) {
    return { ok: false, error: 'Parâmetro ano inválido.' };
  }
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
    return { ok: false, error: 'Parâmetro mes inválido (1 a 12).' };
  }
  return { ok: true, ano, mes };
}

function intervaloMes(ano: number, mes: number): { dataInicio: string; dataFim: string } {
  const mesStr = String(mes).padStart(2, '0');
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return {
    dataInicio: `${ano}-${mesStr}-01`,
    dataFim: `${ano}-${mesStr}-${String(ultimoDia).padStart(2, '0')}`,
  };
}

export async function handleRodiziosRoute(
  request: Request,
  url: URL,
  sessao: SessaoAutenticada,
  db: DbAdapter,
  cors: Headers,
): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/rodizios' && method === 'GET') {
    const vinculo = exigirVinculo(sessao);
    if (!vinculo.ok) return errorResponse(vinculo.error, vinculo.status, cors);

    const rows = ehGestor(vinculo.perfil.perfil)
      ? await db.query<RodizioRow>(
          `SELECT ${RODIZIO_COLS} FROM public.rodizios ORDER BY data_inicio DESC`,
        )
      : await db.query<RodizioRow>(
          `SELECT ${RODIZIO_COLS} FROM public.rodizios
           WHERE status IN ('publicado', 'travado') OR travado = true
           ORDER BY data_inicio DESC`,
        );

    return okResponse(rows, 200, cors);
  }

  if (path === '/api/rodizios/publicados' && method === 'GET') {
    const vinculo = exigirVinculo(sessao);
    if (!vinculo.ok) return errorResponse(vinculo.error, vinculo.status, cors);

    const rows = await db.query<RodizioRow>(
      `SELECT ${RODIZIO_COLS} FROM public.rodizios
       WHERE status IN ('publicado', 'travado') OR travado = true
       ORDER BY data_inicio DESC`,
    );
    return okResponse(rows, 200, cors);
  }

  if (path === '/api/rodizios/historico-travado' && method === 'GET') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const rows = await db.query<RodizioRow>(
      `SELECT ${RODIZIO_COLS} FROM public.rodizios
       WHERE travado = true OR status = 'travado'
       ORDER BY travado_em DESC NULLS LAST, data_inicio DESC`,
    );
    return okResponse(rows, 200, cors);
  }

  function rodizioEstaTravado(rodizio: { travado?: boolean | null; status?: string | null }): boolean {
    return Boolean(rodizio.travado) || rodizio.status === 'travado';
  }

  if (path === '/api/rodizios/historico-travado-com-itens' && method === 'GET') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const rodizios = await db.query<RodizioRow>(
      `SELECT ${RODIZIO_COLS} FROM public.rodizios
       WHERE travado = true OR status = 'travado'
       ORDER BY travado_em DESC NULLS LAST, data_inicio DESC`,
    );
    if (rodizios.length === 0) return okResponse([], 200, cors);

    const ids = rodizios.map((r) => r.id);
    const itens = await db.query<{
      rodizio_id: string;
      data: string;
      porta: string;
      periodo: string | null;
      auxiliar_id: string | null;
    }>(
      `SELECT rodizio_id, data::text AS data, porta, periodo, auxiliar_id
       FROM public.rodizio_itens
       WHERE rodizio_id = ANY($1::uuid[])
         AND auxiliar_id IS NOT NULL
       ORDER BY data ASC`,
      [ids],
    );

    const porRodizio = new Map<string, Array<{
      rodizioId: string;
      data: string;
      porta: string;
      periodo: string | null;
      auxiliarId: string;
    }>>();

    for (const item of itens) {
      if (!item.auxiliar_id) continue;
      const lista = porRodizio.get(item.rodizio_id) ?? [];
      lista.push({
        rodizioId: item.rodizio_id,
        data: item.data,
        porta: item.porta,
        periodo: item.periodo,
        auxiliarId: item.auxiliar_id,
      });
      porRodizio.set(item.rodizio_id, lista);
    }

    const result = rodizios.map((r) => ({
      id: r.id,
      titulo: r.titulo,
      dataInicio: r.data_inicio,
      dataFim: r.data_fim,
      itens: porRodizio.get(r.id) ?? [],
    }));

    return okResponse(result, 200, cors);
  }

  if (path === '/api/rodizios/por-mes' && method === 'GET') {
    const vinculo = exigirVinculo(sessao);
    if (!vinculo.ok) return errorResponse(vinculo.error, vinculo.status, cors);

    const parsed = parseAnoMes(url);
    if (!parsed.ok) return errorResponse(parsed.error, 400, cors);
    const { dataInicio, dataFim } = intervaloMes(parsed.ano, parsed.mes);

    const isGestor = ehGestor(vinculo.perfil.perfil);
    const rodizios = isGestor
      ? await db.query<RodizioRow>(
          `SELECT ${RODIZIO_COLS} FROM public.rodizios
           WHERE (status IN ('publicado', 'travado') OR travado = true)
             AND data_inicio <= $1::date
             AND data_fim >= $2::date
           ORDER BY travado DESC, data_inicio DESC
           LIMIT 1`,
          [dataFim, dataInicio],
        )
      : await db.query<RodizioRow>(
          `SELECT ${RODIZIO_COLS} FROM public.rodizios
           WHERE status = 'publicado' AND travado = false
             AND data_inicio <= $1::date
             AND data_fim >= $2::date
           ORDER BY data_inicio DESC
           LIMIT 1`,
          [dataFim, dataInicio],
        );

    if (rodizios.length === 0) return okResponse(null, 200, cors);
    const rodizio = rodizios[0];
    const itens = await buscarItensComAuxiliar(db, rodizio.id, isGestor);
    return okResponse({ rodizio, itens }, 200, cors);
  }

  if (path === '/api/rodizios/escala-consolidada' && method === 'GET') {
    const vinculo = exigirVinculo(sessao);
    if (!vinculo.ok) return errorResponse(vinculo.error, vinculo.status, cors);

    const parsed = parseAnoMes(url);
    if (!parsed.ok) return errorResponse(parsed.error, 400, cors);
    const { dataInicio, dataFim } = intervaloMes(parsed.ano, parsed.mes);

    const rodizios = await db.query<RodizioRow>(
      `SELECT ${RODIZIO_COLS} FROM public.rodizios
       WHERE (status IN ('publicado', 'travado') OR travado = true)
         AND data_inicio <= $1::date
         AND data_fim >= $2::date
       ORDER BY travado DESC, data_inicio DESC`,
      [dataFim, dataInicio],
    );

    const isGestor = ehGestor(vinculo.perfil.perfil);
    let rodizioOficial: RodizioRow | null = null;
    let historicoRealizado: RodizioRow | null = null;
    for (const r of rodizios) {
      if (r.titulo.includes('Histórico Realizado')) {
        if (isGestor) historicoRealizado = r;
      } else {
        rodizioOficial = r;
      }
    }

    const itensConsolidados: Array<{
      data: string;
      porta: string;
      auxiliarId: string;
      auxiliarNome: string;
      origem: 'oficial' | 'historico';
      rodizioId: string;
    }> = [];
    const chaveExistente = new Set<string>();

    const processar = async (rodizioId: string, origem: 'oficial' | 'historico') => {
      const itens = await buscarItensComAuxiliar(db, rodizioId, false);
      for (const item of itens) {
        if (!item.auxiliar?.id) continue;
        const chave = `${item.data}-${item.porta.toLowerCase()}`;
        if (origem === 'historico') {
          chaveExistente.add(chave);
        } else if (chaveExistente.has(chave)) {
          continue;
        }
        itensConsolidados.push({
          data: item.data,
          porta: item.porta,
          auxiliarId: item.auxiliar.id,
          auxiliarNome: item.auxiliar.nome,
          origem,
          rodizioId: item.rodizio_id,
        });
      }
    };

    if (historicoRealizado) await processar(historicoRealizado.id, 'historico');
    if (rodizioOficial) await processar(rodizioOficial.id, 'oficial');

    itensConsolidados.sort((a, b) => a.data.localeCompare(b.data));
    const totalItensOficial = itensConsolidados.filter((i) => i.origem === 'oficial').length;
    const totalItensHistorico = itensConsolidados.filter((i) => i.origem === 'historico').length;

    return okResponse(
      {
        rodizioOficial,
        historicoRealizado,
        itensConsolidados,
        totalItensOficial,
        totalItensHistorico,
        totalConsolidado: itensConsolidados.length,
      },
      200,
      cors,
    );
  }

  if (path === '/api/rodizios' && method === 'POST') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const parsed = await parseJsonBody<Record<string, unknown>>(request);
    if (!parsed.ok) return errorResponse(parsed.error, parsed.status, cors);

    const titulo = typeof parsed.data.titulo === 'string' ? parsed.data.titulo.trim() : '';
    const dataInicio = parsed.data.data_inicio;
    const dataFim = parsed.data.data_fim;

    if (!titulo) return errorResponse('Título é obrigatório', 400, cors);
    if (!isValidIsoDate(dataInicio)) return errorResponse('Data de início é obrigatória', 400, cors);
    if (!isValidIsoDate(dataFim)) return errorResponse('Data de fim é obrigatória', 400, cors);
    if (dataFim < dataInicio) {
      return errorResponse('Data de fim não pode ser anterior à data de início.', 400, cors);
    }

    const observacoes = typeof parsed.data.observacoes === 'string' ? parsed.data.observacoes.trim() || null : null;

    const rows = await db.query<RodizioRow>(
      `INSERT INTO public.rodizios (titulo, data_inicio, data_fim, status, travado, observacoes)
       VALUES ($1, $2::date, $3::date, 'rascunho', false, $4)
       RETURNING ${RODIZIO_COLS}`,
      [titulo, dataInicio, dataFim, observacoes],
    );

    return okResponse(rows[0], 201, cors);
  }

  if (path === '/api/rodizios/historico-realizado' && method === 'POST') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const parsed = await parseJsonBody<{
      mesAno?: unknown;
      itens?: unknown;
    }>(request);
    if (!parsed.ok) return errorResponse(parsed.error, parsed.status, cors);

    const mesAno = typeof parsed.data.mesAno === 'string' ? parsed.data.mesAno.trim() : '';
    const matchMesAno = /^(\d{2})\/(\d{4})$/.exec(mesAno);
    if (!matchMesAno) {
      return errorResponse('mesAno inválido (esperado MM/YYYY).', 400, cors);
    }
    const mes = Number(matchMesAno[1]);
    const ano = Number(matchMesAno[2]);
    if (mes < 1 || mes > 12) {
      return errorResponse('Mês inválido em mesAno.', 400, cors);
    }

    if (!Array.isArray(parsed.data.itens) || parsed.data.itens.length === 0) {
      return errorResponse('Nenhum item para salvar no histórico', 400, cors);
    }
    if (parsed.data.itens.length > MAX_ITENS_POR_CHAMADA) {
      return errorResponse(`Limite máximo de ${MAX_ITENS_POR_CHAMADA} itens por operação.`, 400, cors);
    }

    const itensValidados: Array<{ data: string; porta: string; auxiliar_id: string; observacoes: string | null }> = [];
    for (const raw of parsed.data.itens) {
      if (typeof raw !== 'object' || raw === null) {
        return errorResponse('Item de histórico inválido.', 400, cors);
      }
      const item = raw as Record<string, unknown>;
      if (!isValidIsoDate(item.data) || typeof item.porta !== 'string' || !item.porta.trim() || !isValidUuid(item.auxiliar_id)) {
        return errorResponse('Cada item de histórico exige data (YYYY-MM-DD), porta e auxiliar_id válidos.', 400, cors);
      }
      itensValidados.push({
        data: item.data,
        porta: item.porta.trim(),
        auxiliar_id: item.auxiliar_id,
        observacoes: typeof item.observacoes === 'string' ? item.observacoes.trim() || null : null,
      });
    }

    const tituloHistorico = `Histórico Realizado — ${mesAno}`;
    const { dataInicio, dataFim } = intervaloMes(ano, mes);

    const resultado = await db.transaction(async (tx) => {
      // Lock transacional por mês/ano para impedir duplicação em requisições concorrentes.
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`rodizios_historico:${mesAno}`]);

      const existente = await tx.query<{ id: string }>(
        `SELECT id FROM public.rodizios WHERE titulo = $1 AND (travado = true OR status = 'travado') LIMIT 1`,
        [tituloHistorico],
      );
      if (existente.length > 0) {
        return {
          conflict: 'Já existe um histórico realizado travado para este mês/ano. Históricos travados são imutáveis.',
        };
      }

      // Cria como rascunho/publicado, insere itens e trava na mesma transação para respeitar o trigger de imutabilidade.
      const criados = await tx.query<RodizioRow>(
        `INSERT INTO public.rodizios (titulo, data_inicio, data_fim, status, travado, observacoes)
         VALUES ($1, $2::date, $3::date, 'publicado', false, 'Histórico realizado registrado automaticamente')
         RETURNING ${RODIZIO_COLS}`,
        [tituloHistorico, dataInicio, dataFim],
      );
      const rodizioId = criados[0].id;

      for (const item of itensValidados) {
        await tx.query(
          `INSERT INTO public.rodizio_itens (rodizio_id, data, porta, periodo, auxiliar_id, observacoes)
           VALUES ($1, $2::date, $3, NULL, $4, $5)`,
          [rodizioId, item.data, item.porta, item.auxiliar_id, item.observacoes],
        );
      }

      const travados = await tx.query<RodizioRow>(
        `UPDATE public.rodizios
         SET status = 'travado', travado = true, travado_em = now()
         WHERE id = $1
         RETURNING ${RODIZIO_COLS}`,
        [rodizioId],
      );

      return { rodizio: travados[0] };
    });

    if ('conflict' in resultado && resultado.conflict) {
      return errorResponse(resultado.conflict, 409, cors);
    }
    return okResponse(resultado.rodizio, 201, cors);
  }

  // Rotas com :id
  const itensMatch = /^\/api\/rodizios\/([^/]+)\/itens$/.exec(path);
  if (itensMatch && method === 'PUT') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const rodizioId = itensMatch[1];
    if (!isValidUuid(rodizioId)) return errorResponse('Identificador de rodízio inválido.', 400, cors);

    const parsed = await parseJsonBody<{ itens?: unknown }>(request);
    if (!parsed.ok) return errorResponse(parsed.error, parsed.status, cors);
    if (!Array.isArray(parsed.data.itens)) {
      return errorResponse('Campo itens deve ser um array.', 400, cors);
    }
    if (parsed.data.itens.length > MAX_ITENS_POR_CHAMADA) {
      return errorResponse(`Limite máximo de ${MAX_ITENS_POR_CHAMADA} itens por chamada.`, 400, cors);
    }

    const itensValidados: Array<{
      data: string;
      porta: string;
      periodo: string | null;
      auxiliar_id: string | null;
      observacoes: string | null;
    }> = [];

    for (const raw of parsed.data.itens) {
      if (typeof raw !== 'object' || raw === null) {
        return errorResponse('Item de rodízio inválido.', 400, cors);
      }
      const item = raw as Record<string, unknown>;
      if (!isValidIsoDate(item.data) || typeof item.porta !== 'string' || !item.porta.trim()) {
        return errorResponse('Cada item exige data (YYYY-MM-DD) e porta válidos.', 400, cors);
      }
      if (item.auxiliar_id !== undefined && item.auxiliar_id !== null && !isValidUuid(item.auxiliar_id)) {
        return errorResponse('auxiliar_id inválido em item de rodízio.', 400, cors);
      }
      itensValidados.push({
        data: item.data,
        porta: item.porta.trim(),
        periodo: typeof item.periodo === 'string' ? item.periodo.trim() || null : null,
        auxiliar_id: typeof item.auxiliar_id === 'string' ? item.auxiliar_id : null,
        observacoes: typeof item.observacoes === 'string' ? item.observacoes.trim() || null : null,
      });
    }

    const txResult = await db.transaction(async (tx) => {
      const rodizios = await tx.query<{ id: string; travado: boolean; status: string }>(
        `SELECT id, travado, status FROM public.rodizios WHERE id = $1 FOR UPDATE`,
        [rodizioId],
      );
      if (rodizios.length === 0) return { notFound: true as const };
      if (rodizioEstaTravado(rodizios[0])) {
        return { conflict: 'Não é permitido alterar itens de um rodízio travado' };
      }

      await tx.query(`DELETE FROM public.rodizio_itens WHERE rodizio_id = $1`, [rodizioId]);

      const inseridos = [];
      for (const item of itensValidados) {
        const rows = await tx.query(
          `INSERT INTO public.rodizio_itens (rodizio_id, data, porta, periodo, auxiliar_id, observacoes)
           VALUES ($1, $2::date, $3, $4, $5, $6)
           RETURNING id, rodizio_id, data::text AS data, porta, periodo, auxiliar_id, observacoes, created_at`,
          [rodizioId, item.data, item.porta, item.periodo, item.auxiliar_id, item.observacoes],
        );
        inseridos.push(rows[0]);
      }

      return { itens: inseridos };
    });

    if ('notFound' in txResult) return errorResponse('Rodízio não encontrado.', 404, cors);
    if ('conflict' in txResult && txResult.conflict) return errorResponse(txResult.conflict, 409, cors);
    return okResponse(txResult.itens, 200, cors);
  }

  const acaoMatch = /^\/api\/rodizios\/([^/]+)\/(publicar|travar|cancelar)$/.exec(path);
  if (acaoMatch && method === 'POST') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const rodizioId = acaoMatch[1];
    const acao = acaoMatch[2];
    if (!isValidUuid(rodizioId)) return errorResponse('Identificador de rodízio inválido.', 400, cors);

    const txResult = await db.transaction(async (tx) => {
      const rodizios = await tx.query<{ id: string; travado: boolean; status: string }>(
        `SELECT id, travado, status FROM public.rodizios WHERE id = $1 FOR UPDATE`,
        [rodizioId],
      );
      if (rodizios.length === 0) return { notFound: true as const };
      const atual = rodizios[0];

      if (acao === 'publicar') {
        if (rodizioEstaTravado(atual)) return { conflict: 'Rodízio travado não pode ser publicado diretamente' };
        const rows = await tx.query<RodizioRow>(
          `UPDATE public.rodizios SET status = 'publicado' WHERE id = $1 RETURNING ${RODIZIO_COLS}`,
          [rodizioId],
        );
        return { rodizio: rows[0] };
      }

      if (acao === 'cancelar') {
        if (rodizioEstaTravado(atual)) return { conflict: 'Rodízio travado não pode ser cancelado' };
        const rows = await tx.query<RodizioRow>(
          `UPDATE public.rodizios SET status = 'cancelado' WHERE id = $1 RETURNING ${RODIZIO_COLS}`,
          [rodizioId],
        );
        return { rodizio: rows[0] };
      }

      // acao === 'travar'
      if (rodizioEstaTravado(atual)) return { conflict: 'Rodízio já está travado' };
      const countRows = await tx.query<{ total: string | number }>(
        `SELECT count(*)::int AS total FROM public.rodizio_itens WHERE rodizio_id = $1`,
        [rodizioId],
      );
      if (Number(countRows[0]?.total ?? 0) === 0) {
        return {
          badRequest: 'Não é possível travar um rodízio sem itens. Adicione pelo menos um item antes de travar.',
        };
      }
      const rows = await tx.query<RodizioRow>(
        `UPDATE public.rodizios
         SET status = 'travado', travado = true, travado_em = now()
         WHERE id = $1
         RETURNING ${RODIZIO_COLS}`,
        [rodizioId],
      );
      return { rodizio: rows[0] };
    });

    if ('notFound' in txResult) return errorResponse('Rodízio não encontrado.', 404, cors);
    if ('conflict' in txResult && txResult.conflict) return errorResponse(txResult.conflict, 409, cors);
    if ('badRequest' in txResult && txResult.badRequest) return errorResponse(txResult.badRequest, 400, cors);
    return okResponse(txResult.rodizio, 200, cors);
  }

  const idMatch = /^\/api\/rodizios\/([^/]+)$/.exec(path);
  if (!idMatch) return null;

  const rodizioId = idMatch[1];
  if (!isValidUuid(rodizioId)) return errorResponse('Identificador de rodízio inválido.', 400, cors);

  if (method === 'GET') {
    const vinculo = exigirVinculo(sessao);
    if (!vinculo.ok) return errorResponse(vinculo.error, vinculo.status, cors);

    const rodizios = await db.query<RodizioRow>(
      `SELECT ${RODIZIO_COLS} FROM public.rodizios WHERE id = $1 LIMIT 1`,
      [rodizioId],
    );
    if (rodizios.length === 0) return errorResponse('Rodízio não encontrado.', 404, cors);

    const rodizio = rodizios[0];
    const isGestor = ehGestor(vinculo.perfil.perfil);
    if (!isGestor && (rodizioEstaTravado(rodizio) || rodizio.status !== 'publicado')) {
      return errorResponse('Acesso negado a rodízio não disponível para este perfil.', 403, cors);
    }

    const itens = await buscarItensComAuxiliar(db, rodizio.id, isGestor);
    return okResponse({ rodizio, itens }, 200, cors);
  }

  if (method === 'DELETE') {
    const gestor = exigirGestor(sessao);
    if (!gestor.ok) return errorResponse(gestor.error, gestor.status, cors);

    const txResult = await db.transaction(async (tx) => {
      const rodizios = await tx.query<{ id: string; status: string; travado: boolean }>(
        `SELECT id, status, travado FROM public.rodizios WHERE id = $1 FOR UPDATE`,
        [rodizioId],
      );
      if (rodizios.length === 0) return { notFound: true as const };
      if (rodizioEstaTravado(rodizios[0])) return { conflict: 'Rodízio travado não pode ser excluído' };
      if (rodizios[0].status !== 'rascunho') {
        return { conflict: 'Apenas rodízios em rascunho podem ser excluídos' };
      }

      await tx.query(`DELETE FROM public.rodizios WHERE id = $1`, [rodizioId]);
      return { deleted: true as const };
    });

    if ('notFound' in txResult) return errorResponse('Rodízio não encontrado.', 404, cors);
    if ('conflict' in txResult && txResult.conflict) return errorResponse(txResult.conflict, 409, cors);
    return okResponse(null, 200, cors);
  }

  return null;
}
