# Evidências de backup operacional Supabase — 30/11/2026

## Resultado observado pelo operador
- Aplicação master 22eeccc em cópia local independente, acesso por Magic Link; dezembro visível antes e depois da redefinição autorizada da senha PostgreSQL. Fluxo de redefinição de senha Auth não homologado (formulário não abriu).
- PostgreSQL cliente 17.12; origem 17.11; conexão direta com transaction_read_only=on.
- Dump custom portaria-completo.dump, 441725 bytes, 30/11/2026 12:43:17 BRT.
- SHA-256 informado: 466B2377BC67C5783B8BE97895F7818B1E8EEF09E2BF4ED21DD917DF88776F00.
- pg_restore --list: cinco tabelas públicas e auth.users presentes.
- Instância local dedicada 127.0.0.1:5433, banco portaria_restore_20261130, autenticação SCRAM. Instância anterior preservada.
- Restauração seletiva de 65 entradas em transação única, no-owner/no-privileges, exit-on-error, saída sem erro; inclui 6 tabelas, 5 funções públicas, 4 funções auth, 4 gatilhos históricos, 5 FKs, pgcrypto e uuid-ossp.
- Comparação origem/restauração informada pelo operador: auxiliares 9/9, restrições 8/8, rodízios 9/9, itens 432/432, vínculos 4/4, identidades auth 3/3, FKs validadas 5/5.
- Rodízios maio 56, junho 52, histórico julho 8, julho 52, agosto 56, setembro 52, outubro 52, novembro 52, dezembro 52. Oito travados; outubro publicado/destravado. Dezembro 01–31/12 travado.
- Todos os quatro vínculos são admin, para três identidades distintas. Deduplicação e mapa privado de UUIDs ainda pendentes; não copiar perfis de fixtures HML sobre perfis reais.
- Acentuação exibida incorretamente no terminal em ambas as consultas; não concluir corrupção nem corrigir conteúdo sem prova.

## Limites e próximos controles
Evidências provenientes das saídas compartilhadas pelo operador, não de acesso direto aos arquivos locais. Recuperação operacional comprovada no escopo selecionado; não prova recuperação integral dos serviços gerenciados Auth/Vault/Realtime, roles, grants, RLS ou objetos excluídos. Comparação de contagens, períodos, status e FKs não é igualdade integral de registros. Próximo controle: comparar fingerprints determinísticos por tabela (somente agregados; nenhum hash individual de credencial), verificar anomalias históricas, sem modificar a origem. Manter dump protegido fora do Git. Não registrar PII, tokens, senhas, hashes de senhas ou dumps no repositório.

A fonte Supabase continua operacional; inventário e backup de corte deverão ser renovados após congelamento autorizado das escritas. SQL12 não executada. Nenhuma autorização de importação de dados reais ou publicação decorre deste documento. Gate de backup restaurável deve ser avaliado com escopo explícito e evidência final; NO-GO de produção permanece.

## Validação de conteúdo — 30/11/2026
Operador atualizou clone local por fast-forward até f7d8f42 e executou 14_backup_content_fingerprint_readonly.sql na origem e restauração, ambas com COMMIT sem erros. Cinco SHA-256 agregados idênticos (contagens 9, 8, 9, 432, 4). Três identidades e três emails confirmados em ambos; um grupo duplicado, zero conflitos de perfil/auxiliar segundo consulta; oito itens históricos fora do intervalo em ambos. A comparação de conteúdo operacional está aprovada no snapshot comparado. Auth.users verificado apenas por agregados, não por conteúdo integral. Preservar anomalias históricas; deduplicação e mapa de identidades ainda não executados. Nenhuma escrita na origem ou Neon. Os gates de segurança, importação e publicação permanecem pendentes.
