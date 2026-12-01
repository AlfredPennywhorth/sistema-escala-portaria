# Ensaio transacional sintético — 30/11/2026

## Ambiente
Projeto blue-sky-02214231; branch descartável hml-importacao-sintetica-20261130 (br-snowy-haze-b6tsuc6b), filha de br-little-hill-b6q7979y; banco rodizio_portas; endpoint ep-shiny-dew-b6wagjq3. Criada inicialmente sem compute; criação com timeout customizado recusada HTTP 412; compute criado com defaults. Data API herdada habilitada; por isso ensaio restrito a transação revertida, sem importação real, sem alterar integração. Endpoint desabilitado ao final, confirmado pela API. Branch preservada. Não houve alteração na branch pai, HML principal ou produção, nem aplicação SQL12.

## Inspeção
Rodizios: revisao bigint NOT NULL default 0; status check rascunho/publicado/travado/cancelado. Gatilho BEFORE UPDATE/DELETE de rodizios bloqueia OLD.travado. Gatilho BEFORE INSERT/UPDATE/DELETE de itens bloqueia movimentação em histórico travado. FK de item para rodízio e auxiliar. Não desabilitados.

## Ensaio executado
Via run_sql_transaction como proprietário do banco: tabela temporária de resultado ON COMMIT DROP; bloco PL/pgSQL com subtransação e UUIDs fictícios exclusivos. Dois cabeçalhos inicialmente rascunho/destravados/revisao=0, três itens, um fora do intervalo (30/11 para dezembro). Atualização de um cabeçalho para travado e outro publicado/destravado. Conferência dos três itens, data histórica e estados finais. Três negativas com mensagens esperadas: INSERT item em travado, UPDATE item travado e UPDATE cabeçalho travado. Exceção intencional SQLSTATE ZX001 reverteu subtransação; ausência de fixtures conferida. Resultado positivo retornado. Não foram executados DELETE, testes JWT/RLS, commit de importação persistente, mapeamento de identidades nem importação de auxiliares/restrições reais.

## Reconciliação
Antes e após: rodizios 10, itens 9; MD5 agregado rodizios e97b83ac572e7d62637b36d7d3849f5e; itens 8862d062cd3be686eccde00bf777e146. Nenhuma diferença detectada. Prova de rollback de subtransação e estratégia de carga de cabeçalhos/itens com gatilhos ativos. Não equivale ao gate de rollback operacional completo ou restauração de branch. Próximos: ensaio de importação integral em destino isolado com API desabilitada, identidade privada, concorrência SQL13, SQL12 mediante autorização. NO-GO produção.
