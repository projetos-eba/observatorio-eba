# P13 · Execução, capacidade e rentabilidade

**Projetos** mantém o contexto, as tarefas e as próximas entregas de cada projeto. **Execução** reúne as mesmas tarefas em quadro ou lista, com recortes por cliente, projeto, responsável e prazo. Hoje usa a mesma consulta para os vínculos e prazos. A captura em Execução pode começar só com um título.

## Operação e esforço

Uma recorrência tem data inicial, frequência, responsável, checklist e opção de pausa. O primeiro acesso autorizado a Hoje ou Execução materializa as ocorrências vencidas. A combinação de série e data impede duplicação mesmo com acessos simultâneos. A geração por acesso dispensa um Worker. A retomada gera as datas futuras a partir da retomada e preserva as tarefas já criadas.

O painel de capacidade usa semanas de segunda a domingo. Disponibilidade pertence à pessoa e à semana. A estimativa pertence à tarefa e entra na semana do prazo. Horas comprometidas vêm da reserva explícita. Esforço realizado usa a data do apontamento e identifica retrabalho. A alteração do apontamento preserva suas revisões. Horas legadas continuam visíveis e podem ser reconciliadas no primeiro apontamento.

## Rentabilidade

O fechamento mensal usa a receita realizada informada e preserva a origem do contratado, da receita recebida, do esforço e dos custos. A contribuição desconta mão de obra registrada, custos diretos, implantação e impostos informados. O resultado operacional gerencial desconta também o rateio fixo, que pode usar horas realizadas ou divisão igual. O cálculo distribui centavos residuais de forma determinística. Recebimentos aparecem separadamente. Registros ausentes deixam o fechamento parcial. Zero confirmado entra normalmente no cálculo.

A prévia se atualiza com os registros disponíveis. Cada fechamento gravado congela as fontes e valores de uma revisão, que pode ser novamente consultada. A alocação de custo e a gravação do fechamento exigem o papel de administração. O acesso à execução e aos registros vinculados continua sujeito ao escopo do projeto ou do cliente.

## Publicação e reversão

A migração aditiva `0028_execucao_capacidade_rentabilidade.sql` cria o histórico de execução, a captura pessoal e a chave de recorrência. Aplique a migração antes de publicar o Pages. Em caso de reversão do Pages, preserve as novas tabelas para recuperar os registros ao republicar o P13. Tarefas de entregas e projetos permanecem nos registros originais.

A jornada integrada roda com `node scripts/check-execucao-p13.mjs` após `npm run build:pages:upload`.

O painel de Projetos e a fila compartilhada seguem a referência de tarefas do Figma. Os painéis de capacidade e rentabilidade usam os componentes e tokens Adaptive Lime do HUB. [Projeto Lançamento Q1 no Figma](https://www.figma.com/design/CfVPLoIGf52epkXPHdg8ea/HUB-EBA-Projeto?node-id=13-1105)
