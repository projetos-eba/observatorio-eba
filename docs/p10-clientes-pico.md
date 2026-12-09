# P10 · Clientes, Método PICO e decisões

A Carteira reúne contas, decisões e atas. A ficha abre as operações da conta e a jornada mostra o foco atual entre Posicionar, Impulsionar, Converter e Otimizar. As referências visuais usam o Adaptive Lime e o shell compartilhado do HUB. [Ficha de escopo no Figma](https://www.figma.com/design/CfVPLoIGf52epkXPHdg8ea/HUB-EBA-Projeto?node-id=13-827) · [Referências visuais](https://www.figma.com/design/CfVPLoIGf52epkXPHdg8ea/HUB-EBA-Projeto?node-id=18-259)

## Fluxos e dados

- A Carteira lê as contas do CRM e mantém todos os contratos quando uma conta recebe novas vendas. O cadastro direto usa a mesma identidade de empresa. A configuração em quatro etapas pode ser retomada e preenche serviço, objetivo, responsável e contato a partir da passagem comercial disponível.
- O foco muda após confirmação com motivo. A meta e as medições semanais continuam no registro da conta. Sugestões da equipe entram no plano após revisão de critérios, responsável e prazo. Planos podem apontar para projetos ativos da mesma conta que estejam acessíveis à pessoa.
- A pauta mantém inclusão manual e fechamento semanal por administrador. Uma decisão pode referenciar uma versão específica de uma medição. Uma revisão na ata mantém o ID da decisão e registra a nova versão. As atas semanais fechadas continuam consultáveis no arquivo.
- A ata por cliente guarda rascunho, participantes, evidências, decisões, próximos passos e revisões. Após confirmação, um compromisso cria uma tarefa na Execução com vínculo de volta à ata e à decisão selecionada. Se o plano indicar um projeto ativo e a pessoa escolhida participar dele, o projeto recebe o vínculo.
- O compartilhamento copia o endereço da ata. A leitura continua sujeita ao acesso à conta e à visibilidade do rascunho. Os vínculos do projeto passam pelo escopo de projetos, inclusive ao aparecerem na Execução.

## Migração e reversão

A migração aditiva `0025_clientes_pico.sql` acrescenta registros versionados e vínculos de atas com decisões e tarefas. Execute a migração antes de uma publicação do código P10. Em uma reversão de frontend, volte ao artefato Pages anterior e preserve as tabelas e os dados P10. O fluxo de retomada fica disponível quando o artefato P10 voltar. Qualquer publicação de produção requer aprovação própria.

## Verificações

- TypeScript, lint, build e verificação do artefato Pages.
- Suite Pages em Miniflare para passagem CRM, retomada e isolamento, concorrência do foco, medição histórica, revisão com versão exata e conversão idempotente em tarefa.
- Regressão do CRM, Carteira, P06 e P07 com D1 e R2 locais. A suíte do artefato também verifica Projetos, Biblioteca e Hub de Conteúdo.
- Prévia com dados fictícios em desktop e mobile. A validação cobre seleção de conta, foco pelo teclado, retorno de foco, fluxo da ata e retomada do cadastro.

O aceite do P10 em produção e a atualização das evidências no Figma seguem a revisão do PR.
