import { createRemoteJWKSet, jwtVerify } from 'jose';
import { isValidUuid } from './http';
import type { DbAdapter, PerfilUsuario, SessaoAutenticada, UsuarioPerfil } from './types';

export interface JwtVerifier {
  verifyToken(token: string): Promise<{ sub: string }>;
}

/**
 * Valida o JWT emitido pelo Neon Auth usando a chave pública JWKS (/.well-known/jwks.json).
 * Não depende da Neon Data API e nunca confia em payloads sem verificação de assinatura.
 */
export function createNeonAuthVerifier(neonAuthUrl: string): JwtVerifier {
  const base = neonAuthUrl.replace(/\/+$/, '');
  const jwksUrl = new URL(`${base}/.well-known/jwks.json`);
  const jwks = createRemoteJWKSet(jwksUrl);

  return {
    async verifyToken(token: string): Promise<{ sub: string }> {
      const { payload } = await jwtVerify(token, jwks, {
        clockTolerance: 10,
      });
      if (!isValidUuid(payload.sub)) {
        throw new Error('JWT sem identificador de usuário válido (sub).');
      }
      return { sub: payload.sub };
    },
  };
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

export async function autenticarRequisicao(
  request: Request,
  verifier: JwtVerifier,
  db: DbAdapter,
): Promise<
  | { ok: true; sessao: SessaoAutenticada }
  | { ok: false; status: 401; error: string }
> {
  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, status: 401, error: 'Token de autenticação ausente.' };
  }

  let userId: string;
  try {
    const verified = await verifier.verifyToken(token);
    userId = verified.sub;
  } catch {
    return { ok: false, status: 401, error: 'Token de autenticação inválido ou expirado.' };
  }

  const rows = await db.query<UsuarioPerfil>(
    `SELECT id, user_id, auxiliar_id, perfil, created_at
     FROM public.usuarios_auxiliares
     WHERE user_id = $1
     LIMIT 1`,
    [userId],
  );

  return {
    ok: true,
    sessao: {
      userId,
      perfil: rows[0] ?? null,
    },
  };
}

export function exigirVinculo(
  sessao: SessaoAutenticada,
): { ok: true; perfil: UsuarioPerfil } | { ok: false; status: 403; error: string } {
  if (!sessao.perfil) {
    return {
      ok: false,
      status: 403,
      error: 'Usuário autenticado sem vínculo cadastrado em usuarios_auxiliares.',
    };
  }
  return { ok: true, perfil: sessao.perfil };
}

export function ehGestor(perfil: PerfilUsuario): boolean {
  return perfil === 'admin' || perfil === 'coordenadora';
}

export function exigirGestor(
  sessao: SessaoAutenticada,
): { ok: true; perfil: UsuarioPerfil } | { ok: false; status: 403; error: string } {
  const vinculo = exigirVinculo(sessao);
  if (!vinculo.ok) return vinculo;
  if (!ehGestor(vinculo.perfil.perfil)) {
    return {
      ok: false,
      status: 403,
      error: 'Ação restrita a perfis Administrador ou Coordenadora.',
    };
  }
  return vinculo;
}
