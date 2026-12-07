# P02 · Design System e formulários

Entrega preparada em 6 de dezembro de 2026 sobre o commit `ecf2041` de `main`. A ficha do P02 e as quatro referências orientam a composição de Hoje, captura rápida, ficha de oportunidade e cadastro guiado. [Figma · P02](https://www.figma.com/design/CfVPLoIGf52epkXPHdg8ea/HUB-EBA-Projeto?node-id=13-90)

## Decisões

- **Navegação.** O [shell](../app/workspace/shell.tsx) mantém os pontos de entrada existentes nos grupos Meu espaço, Negócios, Operação, Conhecimento e Configurações. As vistas internas são recolhíveis. Conteúdo, Carteira e Integrações reaproveitam a navegação e mantêm seus controles específicos. O Radar legado mantém a própria interface e segue acessível pelo menu Conhecimento.
- **Interface.** Os [tokens](../app/workspace/design-system.css) usam `#0C110E` como fundo, `#17231B` para superfícies e `#D2FF48` para ações. Manrope, ícones Lucide, rótulos persistentes e estados de seleção com ícone dão continuidade às referências. A tela [Hoje](../app/page.tsx) segue a grade de seis cartões da referência, com arte de cérebro no banner e a captura no cabeçalho e na navegação. Conteúdos recentes, Biblioteca, Clientes e compromissos usam os registros autorizados dos módulos existentes. O Pulso da semana fica disponível abaixo da grade.
- **Captura rápida.** A [captura](../app/workspace/capture.tsx) cria tarefas de Execução para clientes acessíveis à pessoa autenticada. O tipo, o prazo e a estimativa aparecem em opções expansíveis. O tipo inicial é Solicitação, o vencimento inicial é Hoje e a pessoa autenticada fica como responsável. A captura universal com Inbox, notas, ideias, links e referências pertence ao P03.
- **Ficha e assistente.** A [ficha](../app/crm/detail.tsx) preserva o contexto da lista, dá destaque a Registrar retorno e reúne os ajustes comerciais, histórico e contatos. O [assistente](../app/crm/forms.tsx) percorre Oportunidade, Necessidade, Proposta e Revisão, com atalhos de edição. As sugestões de serviço preenchem o campo existente, que continua editável. A etapa comercial, o nome e os identificadores seguem o modelo do CRM.
- **Rascunhos e falhas.** Rascunhos vivem no armazenamento de sessão da aba, vinculados à pessoa e, para edições, à revisão e à ficha. Fechar ou atualizar a página na mesma aba preserva os campos. Uma aba nova ou a sessão em outro dispositivo pode começar sem rascunho. A confirmação usa os identificadores e controles de idempotência das APIs atuais. Estados de autenticação, indisponibilidade e ausência de clientes oferecem uma ação de recuperação.
- **Controles.** Empresa com sugestões em lista nativa, cartões de rádio, datas rápidas, filtros marcáveis e alternância de fila preservam operação por teclado. A captura combina faixa e valor exato para estimativa, e o [Funil](../app/workspace/range.tsx) combina faixa de mensalidade com dois campos numéricos. O Kanban mantém seleção de etapa e botão Mover para operar sem arraste.

O [padrão Confortável](identidade-visual.md#espaçamento-confortável) define os tokens de espaçamento, os tamanhos mínimos e os critérios de encaixe em todas as telas do Hub.

## Verificação

| Critério | Evidência |
| --- | --- |
| Padrões em jornadas reais | Chrome com Worker e D1 descartáveis. Captura salva uma tarefa ligada à conta autorizada. CRM grava oportunidade, objetivo, mensalidade e link HTTPS. A ficha reabre o mesmo registro e confirma o retorno agendado. |
| Continuidade e validação | Navegação entre etapas, reabertura de rascunhos e retorno ao elemento acionador testados. A captura preserva os dados em uma falha simulada de gravação e salva na nova tentativa. O formulário orienta a identificação da empresa ou contato e valida o link HTTPS. |
| Operação por teclado e toque | Exercitados Esc, setas nos cartões de rádio, ajuste das faixas, foco e menu. A revisão inclui Chrome com viewport de 390 × 844, emulação de toque e movimento de cartão no Kanban por seletor e botão. |
| Contraste | Razões de luminância calculadas sobre os tokens. Texto principal sobre superfície 14,86:1, texto secundário sobre superfície 9,15:1, texto da ação sobre realce 14,60:1 e contorno de campo sobre superfície elevada 3,25:1. |
| Compatibilidade | TypeScript, lint com 16 avisos preexistentes, build do Pages, checagem do artefato e suítes de CRM, Lixeira, Integrações, Biblioteca e publicação passaram. |

Os testes usaram Node.js 26 e Chrome local. A emulação de toque oferece cobertura de layout e interação no Chrome. Navegadores em aparelhos físicos e tecnologias assistivas ficam para a revisão humana.

## Revisão dos controles

A faixa de mensalidade mantém os dois campos, o slider e a filtragem em centavos sincronizados. A edição é aplicada ao sair do campo ou pressionar Enter. Valores fora da faixa são ajustados ao limite com aviso. Um campo apagado restaura o valor anterior e focar um campo sem alterá-lo deixa a faixa como estava.

O fechamento de pauta usa a lista Contas discutidas. Contas sem evidência na semana aparecem desmarcadas e indisponíveis. Ao guardar a ata, as contas marcadas viram Discutido e as demais viram Adiado. A API repete a validação da evidência. O editor de tarefa em Execução recebe foco ao abrir e o devolve ao botão do cartão ao fechar ou salvar.

| Controle revisado | Teclado no Chrome | Toque emulado no Chrome a 390 × 844 |
| --- | --- | --- |
| Faixa de mensalidade do Funil | Setas, centavos, Enter, Tab, limites cruzados, campo vazio e limpeza. | Toque na faixa atualiza o número. Ajuste do máximo e limpeza mantêm o slider e os campos sincronizados. |
| Tags de nicho do Radar | Espaço seleciona e desmarca. Anel de foco visível e gravação confirmada pela API. | Toque seleciona e desmarca. A API devolve o nicho marcado. |
| Edição no cartão de Execução | Enter abre o editor. Esc retorna ao botão. A alteração da estimativa foi conferida pela API após salvar. | Toque abre e salva. A estimativa gravada e o retorno de foco foram conferidos. |
| Checklist da Carteira | Espaço alterna a conta apta. A conta sem evidência está indisponível. | Toque alterna a conta apta. A ata gravada devolve Discutido e Adiado para as contas correspondentes. |
| Rascunho com feedback | A captura recupera os campos após reabrir e recarregar a mesma aba. A falha simulada de gravação preserva os dados. | A reabertura da captura recupera o texto e exibe a confirmação do rascunho. |

Os testes usaram Chrome, um Worker local e dados descartáveis em D1. A verificação de toque foi por emulação. TypeScript, lint, build Pages, teste do pacote e as suítes de CRM, Integrações, Biblioteca e publicação passaram. As alterações reaproveitam as permissões, os contratos e o esquema de dados do HUB.

## Dados e reversão

Esta entrega reutiliza as rotas e o esquema em uso. O rollback pode ser feito pelo procedimento de Pages para reativar a última publicação verificada ou pelo revert do PR. Tarefas e oportunidades salvas são registros normais de Execução e CRM e continuam legíveis após a reversão. [Operação do Cloudflare Pages](cloudflare-pages.md)

**Aceite.** Revisão local concluída. Esta atualização depende da revisão do PR e da confirmação do deploy antes de atualizar a ficha no Figma. P03 recebe os tokens, o diálogo de captura, os padrões de retorno de foco e os estados de rascunho, salvamento e erro recuperável.
