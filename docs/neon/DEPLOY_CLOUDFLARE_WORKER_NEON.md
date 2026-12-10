# Guia de Deploy e Homologação — Cloudflare Worker + Neon Postgres

Este guia substitui definitivamente a **Neon Data API (`apirest`)**, encerrada no Gate 8 em 09/12/2026, por um **Cloudflare Worker** (`worker/`) conectando diretamente ao Neon PostgreSQL via `@neondatabase/serverless`.

## 1. Pré-requisitos (no GitHub Codespaces)

Na raiz do repositório, na branch `feat/cloudflare-worker-neon-api`:

```bash
# Validar frontend (build + testes)
npm ci
npm run build
node --test tests/worker-api-contract.test.mjs

# Instalar dependências e validar o Worker
cd worker
npm install
npm run types
npm run typecheck
npm test
```

## 2. Configurar segredos e fazer deploy do Worker

No terminal do Codespaces, dentro da pasta `worker/`:

```bash
# 1. Autenticar no Cloudflare
npx wrangler login

# 2. Gravar a string de conexão do Neon como secret (NUNCA versionar no Git)
# Use a connection string da branch hml-importacao-real-20261130 / database portaria_importacao_20261130
# com sslmode=require (e role rodizio_portas_owner ou role dedicada com grants explícitos)
npx wrangler secret put DATABASE_URL

# 3. Publicar o Worker
npm run deploy
```

Anote a URL publicada pelo Wrangler, por exemplo:
`https://sistema-escala-portaria-api.<seu-subdominio>.workers.dev`

Teste rápido de saúde (sem credenciais):

```bash
curl https://sistema-escala-portaria-api.<seu-subdominio>.workers.dev/api/health
# Esperado: {"data":{"ok":true,"service":"sistema-escala-portaria-api"},"error":null}
```

Teste negativo de segurança (sem JWT):

```bash
curl -i https://sistema-escala-portaria-api.<seu-subdominio>.workers.dev/api/auxiliares
# Esperado: HTTP 401 {"data":null,"error":"Token de autenticação ausente."}
```

## 3. Importar os 3 vínculos em `public.usuarios_auxiliares` (script privado)

Antes do primeiro login completo no app, execute privadamente no Neon SQL Editor da branch **`hml-importacao-real-20261130`** → database **`portaria_importacao_20261130`** (nunca commitar UUIDs ou e-mails no Git) a inserção dos 3 vínculos já conciliados no SQL15C + SQL20:

- Conferir primeiro em transação com `ROLLBACK` (`3` linhas, `auxiliar_id` válidos, perfis `admin`/`coordenadora`/`auxiliar`, zero alterações nas 4 tabelas operacionais).
- Só então confirmar com `COMMIT`.

## 4. Conectar o frontend (Cloudflare Pages) ao Worker

No **Cloudflare Dashboard → Workers & Pages → projeto do frontend → Settings → Environment variables**:

- `VITE_WORKER_API_URL` = `https://sistema-escala-portaria-api.<seu-subdominio>.workers.dev`
- `VITE_NEON_AUTH_URL` = `https://ep-soft-band-b66bw530.neonauth.c-2.sa-east-1.aws.neon.tech/portaria_importacao_20261130/auth`
- Remover/não definir `VITE_NEON_HOMOLOGACAO_ENABLED` (para abrir a aplicação principal completa `AppPrincipal`, e não a tela antiga de homologação da Data API).
- Se usar domínio customizado ou novo domínio `.pages.dev`, adicione-o em `ALLOWED_ORIGINS` no `worker/wrangler.jsonc` e rode `npm run deploy` novamente.

## 5. Checklist de homologação ponta a ponta

1. **Login:** entrar com conta cadastrada no Neon Auth → `GET /api/me` retorna perfil correto (`200`).
2. **Leituras operacionais:** auxiliares (`9`), restrições (`8`), rodízios (`9`), escala mensal consolidada e histórico travado carregam corretamente.
3. **Proteção de histórico travado:** tentativa de alterar itens ou excluir rodízio travado retorna HTTP `409`.
4. **Escrita atômica:** criar rascunho de teste, salvar itens (`PUT /api/rodizios/:id/itens`), publicar/cancelar e excluir rascunho de teste.
5. **Segurança:** chamada sem token retorna `401`; usuário `auxiliar` tentando criar/editar auxiliar, restrição ou rodízio recebe `403`.
