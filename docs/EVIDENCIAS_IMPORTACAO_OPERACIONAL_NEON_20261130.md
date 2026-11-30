# Evidências da importação operacional isolada — 30/11/2026

## Escopo e autorização
Importação persistente das quatro tabelas operacionais autorizada expressamente pelo operador, exclusivamente no projeto blue-sky-02214231, branch br-plain-recipe-b61kv29s (hml-importacao-real-20261130), banco portaria_importacao_20261130. Sem SQL12, merge, produção ou migração de identidades.

## Execução
Importador no HEAD 1a587c2c7ab9f4b5294edadadab7fc9a2277e3e9. Python 3.14.3, cliente psql 17.12 Windows, servidor 18.7. TLS 1.3, CA explícita, verify-full, channel_binding=require, gssencmode=disable. CI 46507596716 e 46507596797 aprovados; seis testes locais aprovados; revisão Codex sem problemas maiores. Operador reportou DRY RUN VERIFIED: 4/4 SHA-256 equal inside transaction; target empty after rollback. Consulta independente confirmou zero registros nas quatro tabelas, RLS ativa e Data API desabilitada. Após autorização, operador reportou COMMIT VERIFIED: 9/8/9/432; 4/4 SHA-256 equal.

## Reconciliação independente após commit
Consulta ao destino confirmou igualdade dos quatro SHA-256 com baseline do importador (projeção rodizios sem revisao):
| Tabela | Quantidade | SHA-256 |
|---|---:|---|
| auxiliares | 9 | igual |
| restricoes_auxiliares | 8 | igual |
| rodizios | 9 | igual |
| rodizio_itens | 432 | igual |
Total 458. Oito rodízios travados, 52 itens em dezembro travado, outubro publicado/destravado, oito itens históricos fora de período preservados, zero revisões diferentes de zero, zero restrições ou itens órfãos nas referências consultadas. Quatro tabelas com RLS ativa; dois gatilhos de proteção do histórico ativos. Data API desabilitada. Nenhuma informação pessoal, senha ou mapa de identidade registrado.

## Próximos gates
Neon Auth não habilitado na branch isolada (consulta de configuração retornou HTTP 404); tabela public.usuarios_auxiliares ausente no banco de importação conforme consulta ao catálogo. O destino é de carga operacional, não uma aplicação completa. Antes de qualquer habilitação, definir arquitetura de homologação, inventariar esquema e dependências, comparar vínculos reais em leitura local, resolver duplicidade com aprovação explícita, provisionar identidades via mecanismo suportado e verificar login e vínculo. Não copiar auth.users, senhas ou sessões. Não alterar HML principal nem produção. Testes negativos RLS/JWT, concorrência SQL13, decisão SQL12 e cutover continuam pendentes. NO-GO produção.
