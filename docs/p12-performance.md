# P12 · Performance, investigações e relatórios

A visão geral e o recorte por cliente usam os eventos do CRM e as leituras de Performance já armazenadas. O valor contratado e o ticket consideram apenas o valor pontual das vendas ganhas. A conversão usa os desfechos das oportunidades que entraram no período. O funil mostra a última etapa registrada para cada oportunidade da coorte. O comparativo preserva a fonte, a moeda e a cobertura dos dados de mídia. [Referências do HUB EBA no Figma](https://www.figma.com/design/CfVPLoIGf52epkXPHdg8ea/HUB-EBA-Projeto)

## Operação

- Administradores configuram a métrica, a fonte, a janela, a meta, a tolerância e a amostra mínima por cliente. A regra distingue o zero observado dos dados ausentes, incompletos, desatualizados e com erro. O alerta usa uma chave estável por conta, regra, fonte, métrica e janela.
- A investigação guarda a evidência disponível ao primeiro registro. A equipe pode marcar verificações, registrar a conclusão ou dispensar o alerta. Experimentos concluídos e acessíveis da mesma conta podem ser vinculados pela revisão. Uma proposta PICO exige uma investigação resolvida, um responsável, um próximo passo e uma data de revisão. A Carteira mantém o vínculo com a investigação de origem.
- O relatório nasce de um período selecionado ou da revisão semanal existente. A equipe pode editar o resumo, os pontos positivos, os gargalos, as limitações e as ações. A aprovação é administrativa. Cada exportação usa a versão aprovada selecionada, com as métricas, a cobertura, as investigações versionadas e decisões registradas no relatório.
- Um novo relatório ou uma nova versão consome as leituras disponíveis na preparação. Coletas posteriores preservam as versões anteriores. O fluxo usa regras e revisão humana.

## Migração e reversão

A migração `0027_performance_investigacoes.sql` adiciona o histórico de indicadores, investigações e relatórios e a relação versionada com decisões PICO. Aplique a migração antes de publicar o Pages. As tabelas de CRM, coleta, revisão semanal e Carteira existentes são preservadas. O P12 usa as rotas do Pages e as integrações já configuradas.

Em caso de reversão do Pages para o artefato P11, preserve as tabelas da migração 0027. As decisões que já entraram na Carteira continuam disponíveis. Reponha o artefato P12 para recuperar a operação sobre o histórico existente. Exporte o D1 antes de qualquer procedimento de reversão de dados.

## Verificação

O workflow do Pages inclui `node scripts/check-performance-p12.mjs` sobre um D1 local. O teste cobre cálculo comercial, leitura zero, cobertura parcial, desatualização e falha, isolamento por conta, alteração concorrente, vínculo à Carteira, aprovação e PDF de versão fixa após nova coleta. As prévias locais usam dados de teste.
