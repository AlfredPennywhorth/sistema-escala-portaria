---
name: portaria-security-review
description: Revisão consultiva de alterações de segurança, integridade transacional e CI/CD do Sistema de Escala de Portaria.
---

# Revisão SRE — Sistema de Escala de Portaria

## Escopo e autoridade
- Esta skill é **consultiva**. Uma revisão favorável ou CI verde não concede autorização para merge, deploy, SQL, DDL, DML ou modificações nos bancos Neon/Supabase.
- A PR #2 (migração Neon) e os ambientes de produção/homologação são protegidos. Não executar CodeRabbit Verify sem isolamento comprovado no sandbox e no navegador Preview.
- Nunca solicitar, expor ou registrar JWT, OTP, senhas, connection strings, tokens, segredos ou dados pessoais em comentários e logs.
- Utilizar fixtures fictícias e testes offline para análise local; não usar registros reais para testar caminhos negativos.
- Não alterar regras funcionais homologadas sem avaliação de impacto e autorização humana.

## Revisão de autenticação, RLS e RPCs
- Examinar identidade derivada do JWT, perfis, ownership, políticas RLS, GRANT/REVOKE, PUBLIC/anonymous/authenticated e privilégios efetivos.
- Para `SECURITY DEFINER`: exigir necessidade justificada, `search_path` restrito, objetos qualificados, permissões mínimas e proteção contra bypass da RLS. Nunca converter automaticamente uma RPC `SECURITY INVOKER` para DEFINER.
- Conferir os caminhos alternativos de escrita, DML direto e RPC legada; fechamento de permissões deve ser **coordenado** com os consumidores e acompanhado de testes JWT reais autorizados.

## Integridade e concorrência
- Revisar `FOR UPDATE`, revisão esperada/OCC, atualização da revisão na mesma transação, rollback, gatilhos e imutabilidade de escalas travadas.
- Distinguir erro de conflito por revisão (`P0001`), autorização (`42501`) e resultado indeterminado por falha de transporte.
- Não permitir retry automático de escrita após resposta indeterminada: reconciliar estado, revisão e conteúdo completo antes de qualquer nova tentativa.
- Testar idempotência, concorrência com conexões simultâneas e falhas depois do commit em ambiente **descartável autorizado**; não tratar testes sequenciais como prova de concorrência.

## CI/CD, Cloudflare e recuperação
- Identificar commit SHA, workflow/run, artefato, deploy Cloudflare e ambiente; não afirmar correspondência sem evidência.
- Separar gates de build/lint/testes offline dos gates funcionais e transacionais. CI verde não comprova RLS, conectividade ou integridade dos dados.
- Verificar escopo mínimo de `permissions` do GitHub Actions, isolamento de secrets, branch de deploy permitida, hashes de dependências e revisão de alterações de workflow.
- Exigir backup verificável, plano de recuperação, reconciliação e rollback preservando dados antes de migrações autorizadas.
- CodeRabbit Verify permanece bloqueado até isolamento verificável de saída de rede do sandbox **e** do Chromium/Preview. Não contratar recursos pagos ou ativar testes automáticos sem consentimento.

## Formato da revisão
Para cada achado, informar: caminho e trecho afetado, cenário reproduzível, impacto, evidência, severidade e correção proposta, separando **confirmado**, **inferido** e **pendente de teste**.

- **P0:** risco de perda/corrupção de dados, privilégio indevido, bypass de autorização/RLS, operação irreversível.
- **P1:** regressão relevante, falha transacional ou insuficiência de controle/evidência para aprovação.
- **P2:** melhoria de confiabilidade, teste, observabilidade ou manutenção sem impacto imediato confirmado.

Critério de encerramento: evidências rastreáveis ao HEAD revisado, testes apropriados, revisão humana das mudanças críticas e autorização específica para qualquer promoção. Relatar bloqueios sem contorná-los.
