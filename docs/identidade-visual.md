# Identidade visual da evolução

A direção aprovada combina composição editorial escura, imagem de radar, hierarquia tipográfica e cores da EBA. A imagem a seguir registra a direção visual original. A implementação usa essa identidade na navegação, no CRM, no Kanban e na ficha do cliente.

![Prévia aprovada da direção verde para o Observatório](referencias/proposta-visual-eba.png)

| Cor | Aplicação |
| --- | --- |
| Verde profundo `#0A0F0C` | Fundo da navegação e das áreas de trabalho. |
| Verde-limão `#D2FF48` | Ação principal da seção, foco e luz do radar. |
| Amarelo proposto `#F4CA58` | Pendências e prioridades, sempre acompanhadas de motivo escrito. |

Usar tipografia geométrica e numerais tabulares. Na fila comercial, dar mais espaço ao último combinado e à próxima ação. No celular, preservar a ordem de leitura e oferecer controles acionáveis por toque e teclado.

A regra compartilhada para listas suspensas fica no CSS versionado de `app/globals.css`. O ícone tem recuo de 12 px da borda direita e o campo reserva 32 px para separar texto e ícone. Mantenha o controle nativo acionável por teclado e toque.

## Espaçamento Confortável

Confortável é o padrão do Observatório. Separe mais os grupos do que os elementos dentro de cada grupo. Use os tokens de [`app/globals.css`](../app/globals.css) para manter o mesmo ritmo nas telas e nos componentes compartilhados.

| Uso | Medida de referência | Token |
| --- | --- | --- |
| Título e metadado do mesmo item | 4 px | `--space-4` |
| Elementos próximos e distância entre cartões de progresso | 8 px | `--space-8` |
| Ícone e texto, cabeçalho e conteúdo do painel, ações lado a lado | 12 px | `--space-inline` |
| Texto da confirmação e início do grupo de ações | 16 px | `--space-flow` |
| Espaço interno do painel | 20 px no desktop, 16 px até 780 px | `--space-panel` |
| Distância entre painéis ou seções | 24 px no desktop, 16 px até 780 px | `--space-section` |
| Linhas de tarefas e conteúdos | Mínimo de 44 px | `--eba-row-min` |
| Cartões de progresso | Mínimo de 56 px | `--eba-progress-row-min` |
| Linhas de prioridade com título e metadados | Mínimo de 64 px | `--eba-priority-row-min` |
| Botões de confirmação | Mínimo de 44 px de altura e área de 44 × 44 px para a lixeira | `--eba-button-height` |

A escala de espaçamento é **4, 8, 12, 16, 20, 24, 32 e 48 px**, em unidades relativas à fonte raiz. As medidas de alvo e de altura mínima definem o tamanho dos componentes. Use os tokens semânticos em painéis e seções. Use `gap` para a distância entre itens de um grupo e `padding` para o respiro interno. Em listas com divisores, deixe 8 px de respiro acima e abaixo de cada linha. Deixe títulos e metadados quebrarem a linha e permita que os itens cresçam.

Em confirmações destrutivas, use `.eba-confirm-actions` para separar o texto do conjunto de ações em 16 px e espaçar os botões em 12 px. Use a mesma borda, o mesmo raio e a mesma altura em Cancelar e na lixeira. O foco deve ficar visível ao navegar por teclado. Confira a leitura e o encaixe da tela em desktop e a partir de 320 px, incluindo títulos longos e ações próximas. Tabelas densas e Kanban podem manter o padrão de rolagem do próprio componente.

[Carbon Design System · Espaçamento](https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview) · [WCAG 2.2 · Tamanho aprimorado de alvo](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)

## Referências visuais

O arquivo de imagem da primeira publicação está em `public/radar.webp`. O [prompt original](referencias/direcao-de-arte-radar.txt) descreve a arte violeta. A [licença da fonte Manrope](referencias/Manrope-OFL.txt) acompanha o arquivo tipográfico.
