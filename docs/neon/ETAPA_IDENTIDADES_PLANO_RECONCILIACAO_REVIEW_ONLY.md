# Etapa de identidades — preparação de migração (sem execução)

**Estado:** PREPARAÇÃO / REVIEW ONLY. Nenhuma autorização para aplicar SQL12, importar vínculos, alterar RLS, criar usuários, executar merge ou deploy.

## Destino fechado e auditado

- Neon project: `blue-sky-02214231`
- Branch: `br-plain-recipe-b61kv29s`
- Database: `portaria_importacao_20261130`
- PostgreSQL role: `rodizio_portas_owner`
- Database comment: `isolated-import:br-plain-recipe-b61kv29s:20261130`
- Esperado no destino: 3 identidades Neon Auth distintas; 0 vínculos em `public.usuarios_auxiliares`.
- Contagens operacionais de referência: 9 auxiliares, 8 restrições, 9 rodízios, 432 itens.
- Esquema de vínculos: `id uuid PK`, `user_id uuid NOT NULL UNIQUE FK → neon_auth."user"(id)`, `auxiliar_id uuid NULL FK → public.auxiliares(id)`, `perfil text NOT NULL CHECK IN (admin, auxiliar, coordenadora)`, `created_at timestamptz`.
- RLS ativa, política `usuarios_select` restrita a `authenticated`, nenhuma escrita concedida ao cliente.
- SQL17 já aplicado; SQL18 concede somente `SELECT` de vínculos e `EXECUTE` nos dois helpers; outras permissões permanecem bloqueadas.

## Fonte e tratamento privado

O diagnóstico histórico da fonte local identificou 4 vínculos administrativos que correspondem a 3 identidades distintas. O SQL15 original está versionado em `migration/neon/tests/15_identity_mapping_PRIVATE_READONLY.sql`, mas é restrito ao banco local `portaria_restore_20261130` e imprime identificadores individuais: **não executar esse arquivo na restauração de 07/12 nem compartilhar sua saída.** O SQL15B `migration/neon/tests/15b_identity_mapping_20261207_AGGREGATE_READONLY.sql` foi executado pelo operador em `127.0.0.1:5433` / `portaria_restore_20261207`: fingerprint aprovado, 4 vínculos de origem, 3 identidades, 3 vínculos propostos, 1 duplicado e `ROLLBACK`. O SQL15C também foi executado com guardas aprovados, 4 linhas privadas e `psql exit code 0`. O pareamento individual com as contas Neon Auth foi **confirmado pelo operador, sem publicar dados pessoais**, conforme registro de homologação abaixo.

Para o par duplicado, aplicar *somente como critério proposto sujeito a nova auditoria* a escolha determinística `created_at ASC NULLS LAST, id ASC`. **Não eliminar vínculo na origem.** Documentar em arquivo local privado quais registros foram agrupados, por que o remanescente foi escolhido, se existe `auxiliar_id` preenchido e eventuais FKs entrantes. Não enviar e-mails, UUIDs de pessoas, tokens, códigos OTP ou credenciais à PR.

## Gates obrigatórios de preparação

1. Revalidar SQL15B/SQL15C, quando necessário, somente na **restauração local de origem**, em transação somente leitura, comparando contagens e fingerprint previamente validados, sem exportar identificadores ao CI. Resultado do operador registrado abaixo.
2. Reconciliação por identidade: assegurar correspondência bijetiva das três contas Neon Auth existentes e dos três vínculos finais; rejeitar ausência, associação ambígua ou colisão.
3. Validar `auxiliar_id` com FK no banco isolado; se o vínculo é administrativo sem auxiliar, `NULL` é permitido pelo esquema.
4. Conferir os perfis previstos apenas entre `admin`, `coordenadora` e `auxiliar`; não elevar perfil implicitamente.
5. Confirmar novamente banco, branch, comentário do banco, proprietário, três contas, zero vínculos, chaves/constraints, RLS e permissões. Conservar hashes/contagens das quatro tabelas operacionais.
6. Preparar DML de importação **em arquivo separado, privado, não publicado**, com checagem estrita de *exatamente três* vínculos, commit somente após autorização específica do operador. Caso qualquer gate falhe, `ROLLBACK`.
7. Antes de qualquer eventual commit, testar a transação integral com `ROLLBACK` em ambiente isolado e provar: 3 vínculos esperados, IDs de Auth válidos, unicidade, FK, perfis corretos, RLS e nenhuma mutação nas tabelas operacionais.
8. **Não importar** enquanto o HTTP 500 da Data API não tiver causa conhecida ou dispensa fundamentada e expressamente autorizada. A resolução da API, por si só, não autoriza a importação.
9. Pós-importação futura, quando autorizada: conferir contagens, checksums, usuários não vinculados, acesso anon negado, leitura do próprio perfil, impossibilidade de escrita, e preparar reversão específica; manter o relatório sem dados pessoais na PR.

## Cenários de homologação (sem execução neste documento)

| Cenário | Resultado esperado |
|---|---|
| Consulta antes de importar, JWT autenticado válido | HTTP 200, zero registros (sem vínculo) |
| Token ausente ou inválido | Negativa; sem leitura indevida |
| Consulta de usuário comum após importação futura | Somente vínculo próprio, sob RLS |
| Consulta anônima | Sem acesso à tabela |
| INSERT/UPDATE/DELETE pelo cliente | Negados |
| Preview de identidade | Nenhuma rota RPC legada, nenhum atalho com cliente de outra branch |
| Atualização de página | Sessão tratada sem expor JWT/OTP e sem salto para ambiente de produção |

**Não há scripts de escrita executados nem autorização de importação neste documento.**

## Fase privada de mapeamento um-a-um (SQL15C + SQL20)

- **SQL15C**: `migration/neon/tests/15c_source_identity_inventory_20261207_PRIVATE_READONLY.sql` — somente na restauração local `portaria_restore_20261207`, `127.0.0.1:5433`. Confirma fingerprint e 4 vínculos / 3 identidades; mostra **4 linhas privadas**, com ordenação e sinal `proposed_keep`, e termina com `ROLLBACK`. Usar arquivo UTF-8 **sem BOM** no Windows (não `Set-Content -Encoding utf8` no Windows PowerShell 5.1). Não usar o SQL15 antigo de 30/11 nessa restauração.
- **SQL20**: `migration/neon/tests/20_destination_identity_inventory_PRIVATE_READONLY.sql` — somente no banco Neon isolado `portaria_importacao_20261130` / branch `br-plain-recipe-b61kv29s`, com owner e marker exigidos. Verifica 3 identidades únicas e 0 vínculos, lista **3 linhas privadas** com e-mail, UUID e `emailVerified`, e termina com `ROLLBACK`. **Não executar por CI, comentário de PR ou chamada de ferramenta que imprima resultados em conversas.** O operador deve ver a consulta em console privado autorizado.
- **Comparação exclusivamente privada:** normalizar e-mails com `lower(trim(email))`; exigir correspondência bijetiva 3→3 e confirmar a titularidade das contas pelos meios apropriados. Não presumir identidade por semelhança de nome, posição na lista ou UUID de provedores diferentes. **`emailVerified` não é requisito de login nesta branch**: `require_email_verification=false`; o operador observou 1 `true` e 2 `false`. Exigir verificação adicional de propriedade da conta antes de liberar uso operacional, sem alterar flags ou habilitar cadastro de contas por inferência. Se existir divergência, parar e investigar; não criar conta ou redefinir perfil.
- **Critério de preservação:** do grupo de dois vínculos da origem, preservar apenas o registro `rank_within_identity=1` **como proposta**; o outro permanece intacto até autorização expressa. Identificar privadamente associação de cada vínculo ao `auxiliar_id` e perfil correto. Conferir `auxiliar_id` no destino antes de qualquer eventual insert.
- **Evidência pública permitida:** somente `correspondencias_de_email=3`, `vinculos_origem=4`, `vinculos_propostos=3`, `grupo_duplicado=1`, `emailVerified_true=1`, `emailVerified_false=2`, e `ROLLBACK`, conforme verificado pelo operador. Não inferir `titularidade_verificada=3` nem `emails_confirmados=3` a partir de correspondência textual. Não imprimir nem versionar a tabela privada de correspondência, e não enviar aqui linhas pessoais, JWT, OTP, cookies ou senhas.
- **Estado atual (07/12/2026):** SQL15B e SQL15C executados pelo operador na origem local; SQL20 executado pelo operador no Neon SQL Editor, retornando 3 linhas e `ROLLBACK`. Operador relatou **3 correspondências de e-mail confirmadas** entre origem e destino, com `emailVerified`: 1 verdadeiro, 2 falsos. Isto conclui a comparação privada de e-mails, **não** a homologação funcional de autenticação/JWT nem a comprovação independente de titularidade. HTTP 500 da Data API segue pendente. Não há autorização para importar vínculos, alterar flags ou avançar ao SQL12.
- **Encerramento do Gate 8 e mudança de arquitetura (09/12/2026):** SQL19 executado pelo operador no banco isolado `portaria_importacao_20261130` (`hml-importacao-real-20261130` / `br-plain-recipe-b61kv29s`) retornou **21/21 `true`**. Auditoria comparativa somente leitura confirmou que `authenticator`, `authenticated`, `neon_superuser` e `pg_session_jwt 0.5.0` possuem privilégios idênticos aos da branch HML anterior. Ainda assim, requisições autenticadas no endpoint da Neon Data API (`apirest`) seguiram retornando HTTP 500 com `{"message":"Internal service error","code":null,"details":null,"hint":null}`. **Decisão:** descontinuar a dependência da Neon Data API (`apirest`) e adotar um **Cloudflare Worker** (`worker/`) conectando diretamente ao Neon PostgreSQL via `@neondatabase/serverless`, mantendo o Neon Auth para autenticação (validação JWT via JWKS no Worker) e os dados operacionais já validados (`9/8/9/432`).
