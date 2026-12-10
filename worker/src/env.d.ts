// Extensão de tipos para segredos não listados em `vars` do wrangler.jsonc.
// `npm run types` gera `worker-configuration.d.ts` com `NEON_AUTH_URL` e `ALLOWED_ORIGINS`.
interface Env {
  DATABASE_URL: string;
}
