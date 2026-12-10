import { spawnSync } from 'node:child_process';

const requiredBranch = 'chore/neon-migration-prep-20261115';
const previewBranch = 'feat/neon-operacional-copilot';
// Opt-in: prévia dedicada ao banco isolado que recebeu o SQL17.
const identityPreviewBranch = 'fix/neon-auth-isolado-20261207';
// Nova arquitetura pós-Gate 8: frontend completo falando com Cloudflare Worker + Neon Postgres.
const workerPreviewBranch = 'feat/cloudflare-worker-neon-api';
const branch = process.env.CF_PAGES_BRANCH;
if (process.env.CF_PAGES !== '1') {
  console.error('[Homologação] Este comando só pode ser executado no Cloudflare Pages.');
  process.exit(1);
}
if (
  branch !== requiredBranch &&
  branch !== previewBranch &&
  branch !== identityPreviewBranch &&
  branch !== workerPreviewBranch
) {
  console.error('[Homologação] Branch não autorizada.');
  process.exit(1);
}

// Os previews legados não podem publicar no hostname canônico. CF_PAGES_URL é a URL
// imutável do deployment fornecida pelo Cloudflare, não um alias de branch.
// A branch workerPreviewBranch pode publicar tanto em preview quanto na URL fixa do projeto HML.
if (
  (branch === previewBranch || branch === identityPreviewBranch) &&
  !/^https:\/\/[a-f0-9]+\.rodizio-portaria-neon-hml\.pages\.dev\/?$/.test(process.env.CF_PAGES_URL || '')
) {
  console.error('[Homologação] Preview exige URL de deployment isolado do projeto HML.');
  process.exit(1);
}
if (
  branch === workerPreviewBranch &&
  !/^https:\/\/([a-f0-9]+\.)?rodizio-portaria-neon-hml\.pages\.dev\/?$/.test(process.env.CF_PAGES_URL || '')
) {
  console.error('[Homologação] Build do Worker exige domínio do projeto HML.');
  process.exit(1);
}

const identityPreview = branch === identityPreviewBranch;
const workerPreview = branch === workerPreviewBranch;
const env = {
  ...process.env,
  VITE_NEON_HOMOLOGACAO_ENABLED: workerPreview ? 'false' : 'true',
  // Somente esta branch oferece a tela de ingresso; bloqueia rotas legadas com clientes de outras branches.
  VITE_NEON_IDENTITY_PREVIEW: identityPreview ? 'true' : 'false',
  // O build padrão jamais habilita adaptadores de mutação, mesmo com variável herdada.
  VITE_NEON_SQL06_ENABLED: 'false',
  VITE_WORKER_API_URL: workerPreview
    ? process.env.VITE_WORKER_API_URL || 'https://sistema-escala-portaria-api.aws311274.workers.dev'
    : '',
  VITE_NEON_AUTH_URL:
    workerPreview || identityPreview
      ? process.env.VITE_NEON_AUTH_URL ||
        'https://ep-soft-band-b66bw530.neonauth.c-2.sa-east-1.aws.neon.tech/portaria_importacao_20261130/auth'
      : 'https://ep-purple-water-b6agr3hn.neonauth.c-2.sa-east-1.aws.neon.tech/rodizio_portas/auth',
  VITE_NEON_DATA_API_URL: workerPreview
    ? ''
    : identityPreview
      ? 'https://ep-soft-band-b66bw530.apirest.c-2.sa-east-1.aws.neon.tech/portaria_importacao_20261130/rest/v1'
      : 'https://ep-purple-water-b6agr3hn.apirest.c-2.sa-east-1.aws.neon.tech/rodizio_portas/rest/v1',
  // O app legado importa o cliente Supabase, embora o modo de homologação não o utilize.
  // Nunca permitir que a build de testes receba URLs/chaves Supabase reais.
  VITE_SUPABASE_URL: 'https://example.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'test-public-key',
};

console.log('[Homologação] Build exclusivamente Neon, branch validada, sem segredos.');
const result = spawnSync('npm', ['run', 'build'], {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
});
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
