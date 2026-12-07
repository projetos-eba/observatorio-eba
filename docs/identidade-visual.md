# Identidade visual da evolução

A direção que antecedeu o Adaptive Lime combinava composição editorial escura, imagem de radar, hierarquia tipográfica e cores da EBA. A imagem a seguir registra a direção visual original. A primeira implementação usava essa identidade na navegação, no CRM, no Kanban e na ficha do cliente.

![Prévia aprovada da direção verde para o Observatório](referencias/proposta-visual-eba.png)

| Cor | Aplicação |
| --- | --- |
| Verde profundo `#0A0F0C` | Fundo da navegação e das áreas de trabalho. |
| Verde-limão `#D2FF48` | Ação principal da seção, foco e luz do radar. |
| Amarelo proposto `#F4CA58` | Pendências e prioridades, sempre acompanhadas de motivo escrito. |

Usar tipografia geométrica e numerais tabulares. Na fila comercial, dar mais espaço ao último combinado e à próxima ação. No celular, preservar a ordem de leitura e oferecer controles acionáveis por toque e teclado.

A regra compartilhada para listas suspensas fica no CSS versionado de `app/globals.css`. O ícone tem recuo de 12 px da borda direita e o campo reserva 32 px para separar texto e ícone. Mantenha o controle nativo acionável por teclado e toque.

## Adaptive Lime

Adaptive Lime é a direção visual oficial do HUB EBA. A tela Hoje validou a composição de referência. A mesma paleta e os mesmos estados de interação se aplicam aos demais módulos e ao Radar. O visual verde anterior fica registrado como referência histórica.

| Papel | Cor |
| --- | --- |
| Fundo | `#12161A` |
| Sidebar | `#181C20` |
| Superfície | `#23282D` |
| Borda decorativa | `#383E45` |
| Texto principal | `#F4F5F6` |
| Texto secundário | `#AEB5BC` |
| Destaque e foco | `#D2FF48` |

Os tokens em [`app/workspace/tokens.css`](../app/workspace/tokens.css) oferecem três variantes em `data-eba-surface`. Use `standard` para tabelas, listas, editores e formulários, `soft-light` para cards e grades e `accent` para o Pulso, destaque inicial e onboarding. Em Soft Light, três reflexos cinza discretos iluminam o topo central e os dois cantos inferiores. A borda tem um brilho fino que acompanha os reflexos. Use o lima para ação primária, estado selecionado, foco e informação em destaque. A ação secundária tem contorno e a terciária usa texto ou ícone com rótulo acessível. Reserve fundos de status para mensagens sinalizadas também por texto ou ícone.

Use [`AccentSurface`](../app/workspace/accent-surface.tsx) como padrão para o quadro principal de uma página. A base grafite, a borda de 1 px e a iluminação estática ficam em camadas independentes do conteúdo. Em páginas de entrada e descoberta, use a variante com arte e máscaras graduais para proteger a leitura. Concentre a luz no topo e use o reflexo secundário na borda inferior esquerda. Em resumos operacionais, no Kanban e na ficha de material, use `tone="quiet"` para manter o realce na borda. Aplique Standard às tabelas, listas e formulários internos. O Radar usa os mesmos atributos de superfície no HTML e preserva sua arte.

O Pulso mantém a curva e o preenchimento em lima, marca apenas o dia atual com anel e oferece os valores na tabela de detalhes. No celular, o gráfico ocupa a largura do card e os quatro indicadores Soft Light ficam em duas colunas.

Preserve Manrope, a escala de espaçamento e os atalhos ilustrados existentes. Em estados vazios, use arte predominantemente monocromática e uma ação contextual quando houver um fluxo disponível. Em estudos, CRM, formulários e edição, deixe os dados e os controles comandarem a hierarquia. Nos gráficos, ofereça os valores também em texto e diferencie os estados por outros meios além da cor. O Pulso da tela Hoje mostra o histórico diário dos retornos do CRM que a pessoa já pode consultar.

Antes de aprovar uma superfície ou componente, verifique 4,5:1 para texto comum e 3:1 para texto grande e indicadores essenciais, inclusive sobre o ponto mais claro do gradiente. Use um token de contorno próprio quando a borda precisar identificar um controle. Confira foco visível e desobstruído, navegação por teclado e por toque, estados de erro e carregamento e quebra de conteúdo em telas estreitas. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

### Aplicação por contexto

- **Hoje e Biblioteca.** Use Accent no Pulso e nos cabeçalhos de descoberta. Use Soft Light nos painéis que pedem leitura rápida, nos cards do catálogo e em estados vazios com orientação.
- **Ilustrações da tela Hoje.** Preserve o enquadramento dos cards em `public/atalhos/` e a transparência das ilustrações em `public/hoje/estados-vazios/`. Mantenha nomes e descrições dos atalhos disponíveis em texto e use as artes dos estados vazios como decoração. Na grade desktop com hover, as imagens dos atalhos ficam a 60% e voltam a 100% com o ponteiro ou o foco visível. Use o contorno de foco para navegação por teclado.
- **CRM, Carteira, Execução, edição, estudos e configurações.** Use Standard como padrão de trabalho. Use o lima nos controles e em dados destacados. Use o contorno claro nos campos, botões secundários e controles que dependem dessa borda para serem identificados.
- **Radar e Performance.** Use os mesmos tokens no CSS estático, nas tabelas, nos gráficos e nos diálogos. Preserve as marcas de fornecedores e as ilustrações existentes como assets.
- **Confirmações destrutivas.** Mantenha os dois botões em 44 px, com a mesma borda e foco visível. A lixeira usa o estado destrutivo ao passar o mouse. Preserve o texto de confirmação, o cancelamento pelo teclado e o retorno de foco.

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
