import type { ServiceResult } from '../types/supabase';
import { obterJwtNeonAuth } from './neonAuthOnly';

export function isWorkerApiEnabled(): boolean {
  const url = import.meta.env.VITE_WORKER_API_URL;
  return typeof url === 'string' && url.trim().length > 0;
}

export function getWorkerApiBaseUrl(): string {
  const url = import.meta.env.VITE_WORKER_API_URL;
  if (!url || !url.trim()) {
    throw new Error('VITE_WORKER_API_URL não configurada.');
  }
  return url.trim().replace(/\/+$/, '');
}

interface WorkerRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
}

/**
 * Executa uma chamada autenticada (Bearer JWT do Neon Auth) contra o Cloudflare Worker.
 * Retorna sempre no contrato ServiceResult<T> esperado pelos serviços do app.
 */
export async function workerRequest<T>(
  path: string,
  options: WorkerRequestOptions = {},
): Promise<ServiceResult<T>> {
  try {
    const token = await obterJwtNeonAuth();
    if (!token) {
      return { data: null, error: 'Sessão autenticada obrigatória' };
    }

    const base = getWorkerApiBaseUrl();
    const url = new URL(`${base}${path.startsWith('/') ? path : `/${path}`}`);
    if (options.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined && value !== null && value !== '') {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    let bodyStr: string | undefined;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      bodyStr = JSON.stringify(options.body);
    }

    const response = await fetch(url.toString(), {
      method: options.method ?? 'GET',
      headers,
      body: bodyStr,
    });

    const payload = (await response.json().catch(() => null)) as
      | { data?: T; error?: string | null }
      | null;

    if (!response.ok) {
      return {
        data: null,
        error: payload?.error || `Erro na API (${response.status})`,
      };
    }

    if (payload && payload.error) {
      return { data: null, error: payload.error };
    }

    return {
      data: (payload ? payload.data : null) as T,
      error: null,
    };
  } catch {
    return { data: null, error: 'Falha de conexão com a API do Worker.' };
  }
}
