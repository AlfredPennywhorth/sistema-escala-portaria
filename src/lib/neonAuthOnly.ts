import { createClient, SupabaseAuthAdapter } from '@neondatabase/neon-js';

let authClient: ReturnType<typeof createClient>['auth'] | null = null;

/**
 * Cliente exclusivo de autenticação Neon Auth para o modo Cloudflare Worker.
 * Nunca utiliza a Neon Data API (apirest); todas as consultas de dados passam pelo Worker.
 */
export function obterNeonAuthClient() {
  if (authClient) return authClient;
  const authUrl = import.meta.env.VITE_NEON_AUTH_URL;
  if (!authUrl) {
    throw new Error('Configure VITE_NEON_AUTH_URL para autenticação Neon Auth.');
  }

  const client = createClient({
    auth: {
      url: authUrl,
      adapter: SupabaseAuthAdapter(),
      allowAnonymous: false,
    },
    dataApi: {
      // Data API descontinuada; placeholder apenas para satisfazer a assinatura do SDK.
      url: 'https://data-api-disabled.invalid',
    },
  });

  authClient = client.auth;
  return authClient;
}

export async function obterJwtNeonAuth(): Promise<string | null> {
  const { data, error } = await obterNeonAuthClient().getSession();
  if (error || !data.session?.access_token) {
    return null;
  }
  return data.session.access_token;
}
