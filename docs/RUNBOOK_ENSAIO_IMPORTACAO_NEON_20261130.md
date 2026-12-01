# Ensaio de importação Supabase → Neon — 30/11/2026

**Preparação somente. Não autoriza importação real, SQL12, merge ou produção.**

## Baseline
Backup local restaurado em 127.0.0.1:5433/portaria_restore_20261130. 9 auxiliares, 8 restrições, 9 rodízios, 432 itens, 4 vínculos admin, 3 identidades. Dezembro travado com 52 itens. Outubro publicado/destravado. Comparação quantitativa com origem aprovada, fingerprints ainda pendentes. Executar migration/neon/tests/14_backup_content_fingerprint_readonly.sql nas duas bases PG17; comparar cinco hashes e agregados. Não divulgar resultados individuais, credenciais ou dumps. Diferença exige investigação; origem continua em uso.

## Identidades
Quatro vínculos admin para três identidades. Não confundir perfis de teste HML (admin/coordenadora/auxiliar) com perfis reais da origem. Reexecutar auditoria de duplicidade no backup atual. Caso sem conflito, proposta: conservar vínculo mais antigo (created_at, id como desempate determinístico), manter todos IDs originais em mapa privado, exigir aprovação do responsável. Confirmar outras colunas e dependências antes de deduplicar. Se conflito ou referência ao vínculo excluído, abortar. Correlacionar contas de destino provisionadas por mecanismo suportado do Neon Auth, verificar email e identidade por login real, mapear UUID origem→destino um para um. Não copiar auth.users, senhas, tokens ou sessões ao Neon; não gravar mapa no Git. Não elevar perfil de teste como substituto de migração real.

## Importação
1. Preparar branch descartável vazia com esquema Neon revisado, sem Data API/Auth público ativo, acesso restrito. Não reutilizar fixtures da SQL13 nem apagar dados existentes. Confirmar capacidade/quota e plano de recuperação antes de criar recursos.
2. Fazer inventário de colunas/tipos/defaults/checks/FKs/triggers e grants no destino exato. Comparar com origem restaurada. Validar mapeamento explícito de colunas, incluindo revisao inicial proposta 0 para rodízios importados, sem mudar UUIDs de negócio. Não copiar políticas Supabase literalmente.
3. Primeiro ensaiar com dados sintéticos: dois cabeçalhos, um originalmente travado, itens válidos e um item histórico fora de período. A definição 02_security_and_integrity.sql protege INSERT de item em cabeçalho travado e UPDATE/DELETE de cabeçalho já travado. Proposta: em transação isolada, inserir auxiliares/restrições, cabeçalhos em estado temporário permitido não travado, itens preservando datas e IDs, depois aplicar status/travado/travado_em originais. Confirmar demais colunas e triggers antes de executar; nenhum estado transitório deve ser observável fora da transação. Não desabilitar triggers nem RLS. Falha de FK, contagem, estado ou fingerprint implica rollback.
4. Validar ausência de alterações em histórico travado depois da finalização (INSERT/UPDATE/DELETE negativos), preservação de item histórico fora de intervalo, falha proposital no meio da importação e rollback integral. Não confundir este ensaio com concorrência JWT ou SQL12.
5. Somente após aprovação da estratégia, autorização específica e segurança de destino, importar cópia real protegida. Reconciliar 9/8/9/432 e 3 vínculos esperados após deduplicação aprovada; comparar conteúdo por projeção explícita de colunas compartilhadas (excluir revisao nova e mapear user_id). Preservar 8 rodízios travados e outubro publicado/destravado. Provar dezembro 52 itens e integridade FK.
6. Testar recuperação da branch e autenticação real dos usuários antes do GO. Novo backup final após congelamento autorizado de escritas na origem. Sem dual-write. Não desligar Supabase antes de autorização.

## Gates
Fingerprints origem/restauração ainda não executados, mapa privado ainda não preenchido, ensaio sintético ainda não executado. SQL13 concorrência pendente; SQL12 não aplicada. Não marcar gates de publicação como aprovados.
