# P07 — Reativação e continuidade comercial

A aba Reativação do CRM usa a conta, os contatos, a última venda ganha e as interações existentes. A equipe confirma no HUB a data de encerramento, o motivo e a evidência de autorização por contato e canal. Uma nova venda exige nova revisão. O relatório semanal legado continua em Histórico.

## Rotina e dados

A sequência guarda uma cópia do modelo escolhido e uma ocorrência comercial pendente por vez. Os intervalos usam dias corridos e a data real da tentativa, no calendário comercial de São Paulo. Pausar retira a mesma ocorrência de Hoje comercial e retomar permite confirmar a nova data. Respostas encerram as etapas futuras. Um retorno expressamente combinado após uma resposta tem controle próprio na agenda. Revogação cancela as ocorrências pendentes e impede novos contatos. A equipe revisa o texto, faz o contato e registra a interação.

O registro de interação conserva autoria, resultado, data e contexto autorizado. Ao recuperar interesse, o responsável pode vincular uma oportunidade aberta da conta ou abrir o wizard do P06 com conta e contato preenchidos. A publicação vincula a nova oportunidade na mesma transação. As tarefas comerciais de reativação não entram na capacidade ou rentabilidade de Execução.

A migração 0023 é aditiva. A API de Reativação valida o acesso à conta e a autorização do canal em cada ação aplicável. Revisões, chaves únicas e recibos transacionais protegem contra retentativas e alterações simultâneas.

## Revisão e publicação

- Validar com a suíte `node scripts/test-crm.mjs`, que inclui escopo, rascunho, concorrência, avanço, pausa, retomada, resposta, vínculo e revogação em D1 descartável.
- Após a aprovação, registrar o ponto de recuperação, aplicar e conferir apenas a migração pendente `0023_reativacao_comercial` e atualizar o fingerprint do D1 antes do merge que publica o Pages. Se necessário, reverter o Pages ao deploy saudável mantendo o esquema e os dados. O Worker da Biblioteca permanece desativado. [Runbook do Pages](cloudflare-pages.md)
- Registrar o aceite no [Figma](https://www.figma.com/design/CfVPLoIGf52epkXPHdg8ea/HUB-EBA-Projeto?node-id=13-551) após a validação autenticada do desktop e do mobile em produção.
