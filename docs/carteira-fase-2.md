# Clientes e plano PICO

**Clientes** abre a lista da carteira. A conta nasce de uma venda ganha no CRM. Vendas adicionais da mesma empresa aparecem como contratos na mesma ficha, cada uma com seu vínculo comercial.

## Rotina da conta

1. Na ficha, escolha **Configurar indicador** ou abra **Plano PICO**. Defina nicho, responsável, taxa principal, meta e etapa em foco.
2. Use **Registrar medição** para informar contagens e fonte de uma semana completa. A **Visão geral** da ficha compara a medição semanal mais recente com a meta de 90 dias. Em **Resultados**, consulte outras semanas, a variação em pontos percentuais, o menor avanço disponível do funil e as versões anteriores.
3. A partir de uma medição, use **Criar decisão PICO**. A decisão preserva a semana e a versão da evidência. Defina próximo passo, responsável e data de revisão para colocar a decisão na agenda da Visão geral. Use **Criar briefing desta decisão** para enviar o contexto ao Hub de Conteúdo.
4. Em **Plano PICO**, consulte as análises sugeridas de acordo com o nicho e a etapa em foco. O **Histórico** da ficha leva ao evento no CRM ou à versão da decisão ou medição.

A **Passagem para atendimento** reúne escopo, responsável e primeiro compromisso. A proposta abre pelo link cadastrado. Para vendas sem URL, a ficha aponta para a venda no CRM.

## Reunião e importação

Abra **Pauta da semana** para revisar pendências e registrar próximos passos. Quem administra o workspace pode fechar a pauta, indicar os participantes e marcar as contas como discutidas ou adiadas. **Atas** guarda uma cópia das evidências e decisões no momento do fechamento.

Em **Importar CSV**, baixe o modelo e use o ID da conta configurada. Informe a segunda-feira da semana em formato `AAAA-MM-DD` e as quatro contagens na ordem do funil da conta. Uma célula vazia significa dado ausente. Use zero para um zero observado. A prévia sinaliza registros repetidos e correções. Cada lote admite até 50 medições.

| Destino | Rota |
| --- | --- |
| Lista de clientes | `/carteira?vista=contas` |
| Ficha | `/carteira?vista=contas&conta=<id>` |
| Pauta da semana | `/carteira` |
| Atas e ata específica | `/carteira?vista=atas` e `/carteira?vista=atas&ata=<segunda-feira>` |

O [guia de arquitetura](arquitetura.md) descreve as APIs e o controle das revisões.
