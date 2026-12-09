# P11 · Radar, insights e memória de experimentos

O Radar reúne as novidades coletadas e as análises já registradas. O detalhe mostra a informação externa, o impacto potencial e os registros ligados ao sinal. A equipe pode guardar a referência na Biblioteca, escrever um insight ou abrir um experimento com a origem preenchida. Observações pessoais passam pela Caixa de entrada. O comparativo deixa escolher duas novidades e os critérios de consulta. [Referências do HUB EBA no Figma](https://www.figma.com/design/CfVPLoIGf52epkXPHdg8ea/HUB-EBA-Projeto)

## Operação

- O formulário reúne Hipótese, Variável, Métrica, Período e Revisão na mesma página. O rascunho pode ser salvo com título. Para iniciar, preencha as informações de medição e a data de revisão. O fluxo oferece modelos e opção A/B.
- A Memória de experimentos destaca testes em andamento e revisões vencidas. O detalhe reúne tarefas, evidências, registros de execução e o contexto do projeto. Testes existentes e vínculos com decisões continuam disponíveis.
- A conclusão registra o resultado observado ou inconclusivo, limitações, aprendizado e encaminhamento. Repetir ou ajustar abre outro teste com a conclusão anterior vinculada. Quando a conclusão vira um insight, o vínculo aponta para a revisão que foi compartilhada.
- Um insight ligado a experimento, anotação, ata, decisão ou material herda o acesso ao registro de origem. A Biblioteca EBA recebe aprendizados de experimentos gerais. Experimentos de cliente ou projeto podem compartilhar insights com quem já tem acesso ao contexto.
- A ordenação por relevância se baseia nas regras existentes do coletor. Os exemplos do catálogo são identificados e excluídos dos indicadores operacionais.

## Migração e reversão

A migração `0026_memoria_radar.sql` cria o histórico de versões de experimentos e os vínculos de origem dos materiais da Biblioteca. O estado atual permanece em `store_entries`. A migração deve ser aplicada antes de publicar o P11. Nenhum novo Worker é necessário.

Para corrigir uma publicação, prefira um artefato que mantenha os filtros de acesso P11. Se for necessário voltar ao artefato P10 depois de haver dados P11, isole primeiro os registros `tests` e `insights` com `data.flow = 1`. A leitura antiga conhece o escopo dos vínculos de projeto anteriores ao P11 e pode expor o conteúdo desses registros.

Suspenda as gravações durante a reversão, exporte o D1, copie os registros P11 para uma tabela de retenção com as colunas `collection`, `id`, `data` e `revision`, e confira a contagem e os IDs antes de retirá-los da tabela ativa. Preserve o histórico e os vínculos P11. Para retomar, publique a versão com os filtros P11, confira os possíveis conflitos de IDs e restaure os registros com as revisões originais.

## Verificação

O teste `node scripts/check-radar-p11.mjs` roda sobre o build local com Miniflare. Cobre o encadeamento da fonte até o aprendizado, resultados inconclusivos, versões, idempotência, disputa de uma mesma revisão e restrições de marca, conta e projeto. O workflow do Pages inclui esse teste. As prévias desktop e mobile usam dados fictícios.
