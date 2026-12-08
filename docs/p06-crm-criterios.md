# P06 — CRM orientado por critérios e conversão

O CRM mantém o cadastro e os vínculos existentes. Nova oportunidade usa as etapas Oportunidade, Necessidade, Proposta e Próximos passos. Um rascunho pertence ao autor. A publicação usa o mesmo ID e grava ficha, detalhes e histórico na mesma transação. A revisão de cada gravação impede que uma edição mais antiga sobrescreva a nova.

## Rotina e navegação

Hoje apresenta agenda, prioridades, follow-ups e receita recorrente em aberto. O seletor de dia recorta os compromissos. A receita em aberto soma mensalidades das oportunidades vigentes visíveis e apresenta os valores pontuais em separado.

O Funil Comercial reúne o Kanban atual e a leitura histórica. Origem operacional, busca, responsável, próximo passo e mensalidade filtram o quadro e a lista. Período e origem histórica recortam a saúde do funil. Os links legados de Jornada continuam abrindo o mesmo quadro ou registro.

## Funil e evidências

- Cada transição usa a primeira entrada comprovada de cada oportunidade na etapa, com a janela inclusiva em America/Sao_Paulo. O relatório considera os eventos até o fim da janela e atribui a origem registrada no evento. Para eventos anteriores à migração, usa a origem disponível na ficha.
- O denominador soma avanços até a etapa observada e perdas ocorridas antes desse avanço. Pendências e saltos sem visita comprovada ficam fora do denominador. Se a etapa pulada for visitada posteriormente dentro do período e antes do encerramento, o avanço pode contar. Reentradas e regressões preservam o primeiro avanço. A conversão geral mede Entrada → Venda.
- Média e mediana se referem ao tempo decorrido da entrada até o avanço ou perda elegível. A ocupação do Kanban e o tempo na etapa atual são medidas operacionais.
- As metas usam referências iniciais do guia. A versão específica da origem prevalece sobre a geral quando o fim da janela está dentro de sua vigência. O alerta crítico requer pelo menos 20 desfechos. Calibre metas quando houver histórico suficiente por origem.

## Propostas

Os entregáveis e o modelo de cada escopo ficam versionados em Templates e critérios. Alterar um template publica nova versão. A oportunidade conserva os entregáveis e os links da versão aplicada. O PDF usa o R2 privado, separado por oportunidade e protegido pelas mesmas permissões da ficha.

Abrir um modelo configurado e vincular PDF funcionam sem credenciais do Canva. A geração automática aparece quando o Pages tem os secrets `EBA_CANVA_CLIENT_ID` e `EBA_CANVA_CLIENT_SECRET`, e o modelo aplicado é um Brand Template. A conta de serviço precisa ter acesso ao modelo e aos escopos `service:brandtemplate:content:read`, `service:design:content:write` e `service:design:meta:read`. Configure rótulos de texto no modelo com as chaves `titulo`, `cliente`, `escopo`, `investimento`, `recorrencia`, `condicoes`, `prazo`, `resumo` e `entregaveis`. O HUB confirma com a pessoa antes de transmitir os valores e cria uma proposta nova. A conta de serviço pode consumir créditos do Canva quando configurada. [API de preenchimento do Canva](https://www.canva.dev/docs/apps/rest-apis/autofill-guide/) · [Conta de serviço do Canva](https://www.canva.dev/docs/apps/quickstart/?app-surface=Canva+for+your+platform&platform-app-type=Service+app)

## Verificações e publicação

- Rode `npm run lint`, `npx --no-install tsc --noEmit`, `npm run build:pages:upload`, `node scripts/check-pages.mjs dist/pages-upload` e `node scripts/test-crm.mjs`.
- A suíte cobre retomada, concorrência, escopo, PDF privado, interação, transição, conversão, regressão, salto, limites e metas. Use dados fictícios para conferir criação e retomada em desktop e mobile.
- Após aprovar a publicação, registre o ponto de recuperação no D1 e confira a migração pendente `0022_crm_criterios`. Aplique e confirme a migração antes do merge. Verifique as tabelas e o fingerprint de produção, então publique apenas o Pages. A reversão do Pages preserva o esquema aditivo, o D1 e os PDFs no R2. [Runbook do Pages](cloudflare-pages.md)
