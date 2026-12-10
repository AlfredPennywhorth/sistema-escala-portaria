// Gerar/atualizar com `npm run types` (wrangler types) após alterações em wrangler.jsonc.
interface Env {
  DATABASE_URL: string;
  NEON_AUTH_URL: string;
  ALLOWED_ORIGINS: string;
}
