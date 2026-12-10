const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function isValidIsoDate(value: unknown): value is string {
  return typeof value === 'string' && DATE_RE.test(value);
}

export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function isOriginAllowed(origin: string | null, allowedList: string[]): boolean {
  if (!origin) return false;
  for (const pattern of allowedList) {
    if (pattern === origin) return true;
    if (pattern.startsWith('https://*.')) {
      const suffix = pattern.slice('https://*'.length); // ".rodizio-portaria-neon-hml.pages.dev"
      if (origin.startsWith('https://') && origin.endsWith(suffix)) {
        const host = origin.slice('https://'.length, origin.length - suffix.length);
        if (/^[a-z0-9-]+$/i.test(host)) {
          return true;
        }
      }
    }
  }
  return false;
}

export function buildCorsHeaders(request: Request, allowedOriginsRaw: string | undefined): Headers {
  const headers = new Headers();
  const origin = request.headers.get('Origin');
  const allowed = parseAllowedOrigins(allowedOriginsRaw);
  if (origin && isOriginAllowed(origin, allowed)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  return headers;
}

export function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders?: Headers,
): Response {
  const headers = new Headers(corsHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(body), { status, headers });
}

export function errorResponse(
  message: string,
  status: number,
  corsHeaders?: Headers,
): Response {
  return jsonResponse({ data: null, error: message }, status, corsHeaders);
}

export function okResponse<T>(data: T, status = 200, corsHeaders?: Headers): Response {
  return jsonResponse({ data, error: null }, status, corsHeaders);
}

export async function parseJsonBody<T = Record<string, unknown>>(
  request: Request,
  maxBytes = 256 * 1024,
): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number }> {
  const contentLength = request.headers.get('Content-Length');
  if (contentLength && Number(contentLength) > maxBytes) {
    return { ok: false, error: 'Corpo da requisição excede o limite permitido.', status: 413 };
  }
  try {
    let raw: string;
    if (request.body) {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => {});
            return { ok: false, error: 'Corpo da requisição excede o limite permitido.', status: 413 };
          }
          chunks.push(value);
        }
      }
      const merged = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      raw = new TextDecoder().decode(merged);
    } else {
      const buf = new Uint8Array(await request.arrayBuffer());
      if (buf.byteLength > maxBytes) {
        return { ok: false, error: 'Corpo da requisição excede o limite permitido.', status: 413 };
      }
      raw = new TextDecoder().decode(buf);
    }

    if (!raw.trim()) {
      return { ok: false, error: 'Corpo JSON obrigatório.', status: 400 };
    }
    const parsed = JSON.parse(raw) as T;
    if (typeof parsed !== 'object' || parsed === null) {
      return { ok: false, error: 'JSON inválido: esperado objeto.', status: 400 };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, error: 'JSON malformado.', status: 400 };
  }
}
