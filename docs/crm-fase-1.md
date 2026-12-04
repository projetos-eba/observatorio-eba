# CRM comercial

O CRM organiza a venda dos serviços da EBA e a passagem para atendimento. Cada integrante vê as oportunidades que pode acessar conforme os [escopos da conta](operacao-segura.md#permissões).

## Vistas

| Vista | Uso |
| --- | --- |
| **Hoje** | Abre em **Minha fila**. Alterne para **Equipe** e filtre por **Vencidos**, **Hoje** ou **Sem próximo passo**. Use **Registrar retorno** para gravar a interação e combinar a próxima ação. |
| **Funil** | Separe a receita mensal em negociação dos projetos pontuais. Clique em uma etapa do gráfico para filtrar a lista. Consulte dias na etapa, responsável, próximo passo e prazo. Use **Situação** para consultar também ganhos e perdas. |
| **Jornada** | Mova oportunidades entre **Entrada**, **Qualificação**, **Diagnóstico**, **Proposta** e **Negociação**. Use arraste no computador ou **Mover para** seguido de **Mover** por teclado ou toque. O quadro guarda busca, filtros e seção na URL. |
| **Jornada → Vendas concluídas** | Consulte uma linha por venda ganha, da mais recente à mais antiga. **Ver venda** abre a oportunidade de origem. **Abrir ficha do cliente** leva à conta em Clientes. |

No Kanban, cada etapa prioriza retornos vencidos, retornos de hoje, oportunidades sem próximo passo e retornos futuros. O cartão muda de coluna quando a gravação é confirmada. A movimentação registra a etapa, autoria e horário e preserva o responsável e o retorno.

No Funil, **Reativação de ex-clientes** usa a origem atual da oportunidade e a data de registro da atividade. Os totais da semana distinguem agendamentos, conversas, entradas em Proposta e vendas ganhas. Clique no total para abrir a lista de evidências. O agendamento tem evidência estruturada a partir da migração `0007_funil_e_passagem.sql`.

## Cadastro e passagem

- **Nova oportunidade.** Informe empresa ou contato. É possível completar origem, e-mail, telefone e o primeiro contato na mesma tela. O campo de telefone aceita DDI selecionável e grava em formato internacional. Quando há correspondência, use o cadastro de contato existente.
- **Definir retorno.** Registre data e próximo passo sem lançar uma conversa. Use **Registrar retorno** quando já houve interação. As datas seguem o fuso de São Paulo.
- **Marcar como ganho.** Confirme empresa, contato principal, escopo, objetivo, condições, responsável pelo atendimento, primeiro compromisso e pelo menos um valor comercial. O CRM reaproveita a empresa e mantém cada venda ligada à própria passagem. Ao informar uma URL HTTPS da proposta, ela fica disponível na ficha do cliente.
- **Registrar perda.** Informe o motivo. O registro permanece no histórico e pode ser localizado pelo filtro **Perdido** no Funil.

## Links e verificação

| Destino | Rota |
| --- | --- |
| Hoje | `/crm` |
| Funil ou etapa específica | `/crm?vista=funil` e `/crm?vista=funil&etapa=Proposta` |
| Kanban | `/crm?vista=jornada` |
| Vendas concluídas | `/crm?vista=jornada&secao=concluidas` |
| Oportunidade ou atividade | Acrescente `ficha=<id>` e, quando aplicável, `evento=<id>`. O parâmetro legado `vista=contas` abre Vendas concluídas. |

Para conferir o fluxo, crie uma oportunidade, agende retorno, mova para Proposta e confirme o ganho. Verifique a passagem no CRM, a linha em Vendas concluídas e a ficha em Clientes. Rode `node scripts/test-crm.mjs` após o build para validar concorrência, autoria, permissões e retentativa sem duplicação em um D1 descartável.
