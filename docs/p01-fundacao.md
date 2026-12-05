# P01 · Filosofia do produto e arquitetura

Auditoria do código em 5 de dezembro de 2026, a partir do [main f42ea4d](https://github.com/projetos-eba/observatorio-eba/commit/f42ea4d9f273a75a8f626625df6d2b9063bae4a7). O escopo é documental. O [contrato permanente](../AGENTS.md) e este mapa orientam o próximo prompt. O [mapa do Figma](https://www.figma.com/design/CfVPLoIGf52epkXPHdg8ea/HUB-EBA-Projeto?node-id=13-2) liga decisões, referências e aceite do P01.

## Produto e navegação

O HUB conecta captura → organização e vínculos → aprendizado e planejamento → execução → avaliação → preservação do aprendizado. Use uma fonte de verdade por domínio. Cliente e projeto apresentam o contexto dos registros vinculados.

O [shell em uso](../app/workspace/shell.tsx) organiza as rotas em Workspace e Inteligência, com Integrações no rodapé. A navegação atual usa links de documento. Sua substituição exige validar a compatibilidade no build de Pages e o funcionamento de URLs diretas. A tabela define a organização lógica para as próximas entregas.

| Grupo lógico | Ponto de entrada ou entidade atual | Evolução prevista |
| --- | --- | --- |
| Meu espaço | Visão geral em / e /api/visao-geral, busca em /api/busca | Hoje, captura universal, Inbox, anotações e favoritos em P03–P04 |
| Negócios | CRM em /crm, Carteira em /carteira, oportunidades e contas | Projetos e contexto em P05, conversão em P06, reativação em P07 e ciclo cliente/PICO em P10 |
| Operação | /conteudo, /execucao e /performance | Processo editorial em P09, investigação e relatórios em P12, capacidade e rentabilidade em P13 |
| Conhecimento | Biblioteca em /conteudo?vista=biblioteca, /radar e /radar/fontes, /experimentos | Estudo e vínculos de materiais em P08, conexões Radar → Biblioteca → experimento em P11 |
| Configurações | /integracoes, membros do CRM e permissões do workspace | Equipe e acessos, preferências, templates e onboarding por função em P14. Arquivo e restauração em P04, com atalho global na organização proposta |

## Camadas e dependências

| Camada | Base verificada | Decisão P01 |
| --- | --- | --- |
| Experiência | Vinext e React, [shell](../app/workspace/shell.tsx), [busca de navegação](../app/workspace/command.tsx), [componentes](../components/ui) e [estilos](../app/globals.css) | Compor componentes existentes. P02 valida shell e formulários com as três interações em fluxos reais |
| Contexto e conhecimento | Conta do CRM, decisões PICO, vínculo com pauta, materiais e tarefas no [esquema](../db/schema.ts) | Referenciar entidades com IDs estáveis e autorização nas duas pontas. P03–P05 tratam o acervo pessoal e o contexto de projetos |
| Domínio e inteligência | [CRM](../app/api/crm/route.ts), [regras PICO](../app/carteira/model.ts), [motor de Performance](../app/performance/report.ts) e [execução](../app/api/execucao/route.ts) | Manter as regras de negócio fora da interface. Explicar cálculos, alertas, decisões e passagens usando a origem dos dados |
| Persistência e integração | Cloudflare Pages e Workers, D1 com [Drizzle](../db/schema.ts), [migrações 0000–0016](../drizzle) e R2 privado | Preservar stack e contratos. D1 guarda registros e versões. R2 guarda o conteúdo binário registrado no D1. As mudanças futuras de esquema exigem migrações aditivas |

## Rotas e fontes de verdade

O [guia de arquitetura operacional](arquitetura.md) registra as APIs e o ambiente. O inventário abaixo associa cada fronteira a quem escreve ou calcula seus dados.

| Domínio | Página e API | Fonte e dependências |
| --- | --- | --- |
| Hoje e busca | /, /api/visao-geral, /api/busca | A Visão geral agrega CRM, Carteira e compromissos autorizados. As metas pessoais de retorno vivem em workspace_return_goals. A busca devolve referências a clientes, oportunidades, últimas decisões, peças e materiais permitidos. |
| CRM | /crm, /api/crm | crm_companies, crm_contacts, crm_deals e crm_activities mantêm identidade, oportunidade e eventos. crm_accounts e crm_handoffs sustentam a conta ganha e a passagem. |
| Carteira e PICO | /carteira, /api/carteira | Carteira referencia a conta do CRM. carteira_profiles, carteira_measures, carteira_decisions, carteira_agenda e carteira_minutes guardam contexto, medições, decisões, compromissos e atas. Medições e decisões mantêm versões. |
| Editorial e marca | /conteudo, /api/conteudo, /api/conteudo/arquivo | hub_entries mantém registros e versões por marca e tipo. Briefing, aprovação, publicação e resultado preservam referências. Arquivos ficam no R2 privado. |
| Biblioteca e Muse | /conteudo?vista=biblioteca, /api/conteudo/biblioteca e subrotas, /api/knowledge/* | creative_materials guarda versões dos materiais. creative_uploads, creative_parts e creative_jobs apoiam envio e processamento. creative_muse_keys guarda hashes da chave externa. R2 guarda binários. |
| Radar e experimentos | /radar, /radar/fontes, /experimentos, /api/store, /api/sources, /api/experimentos | store_entries guarda coleções records, tests, insights e settings. radar_news e radar_news_runs registram coleta. experiment_decisions liga testes do Radar às decisões da Carteira no escopo da conta. |
| Execução | /execucao, /api/execucao | delivery_tasks, delivery_capacity e delivery_finance sustentam tarefas, capacidade e margem mensal. A visão financeira consulta conta, receita e horas com origem em dados operacionais. |
| Performance | /performance, /api/performance e subrotas | performance_sources, performance_daily, performance_targets e performance_reviews registram fonte, métricas, metas e revisões. Ligações com recursos de integração identificam origem, conta, período, cobertura e moeda. |
| Integrações e identidade | /integracoes, /api/integracoes e subrotas | Cloudflare Access identifica a pessoa. crm_members e workspace_permissions mantêm identidade operacional e concessões. integration_connections, integration_resources, integration_readings, integration_runs e integration_audit mantêm conexões, coletas e rastreabilidade. |

### Passagens que devem continuar funcionando

- **Venda ganha → atendimento.** A [API CRM](../app/api/crm/route.ts) registra desfecho, ganho, conta, passagem e tarefas de onboarding no lote D1. Preserve autorização, revisão e idempotência. Venda é um desfecho. O [modelo](../app/crm/model.ts) guarda as etapas comerciais de Entrada a Negociação.
- **Decisão PICO → pauta.** A [Carteira](../app/api/carteira/route.ts) mantém o vínculo entre a intervenção, a versão da medição e o histórico. O [editorial](../app/api/conteudo/route.ts) mantém a origem de uma pauta derivada e suas edições, com escopo de marca.
- **Fonte → leitura → revisão.** O [agendador](../worker/workspace-schedule.ts) reúne Meta, Google, Radar e revisão de Performance. Use a identificação do recurso e preserve dados anteriores quando houver falha de coleta. O Worker da [Biblioteca](../wrangler.biblioteca.jsonc) processa a fila de mídia e conhecimento em separado.
- **Importação Muse → revisão editorial.** O [contrato da Biblioteca](../app/conteudo/biblioteca/knowledge-contract.ts) preserva fonte e estrutura. O [guia Muse](muse-ai.md) descreve a chave restrita, a revisão do material e a operação manual. IA e credenciais de provedor são opcionais para os fluxos essenciais.

As páginas e APIs existentes são contratos de compatibilidade. Inclua nos testes os acessos de /crm?vista=funil, /crm?vista=jornada, /carteira?vista=contas e /conteudo?vista=biblioteca. O [Worker de acesso](../worker/pages-access.mjs) mantém o redirecionamento de /biblioteca para /conteudo. Um novo grupo lógico pode reutilizar uma rota, aba, drawer ou visualização de origem.

## Permissões, contratos e riscos

O [Worker de acesso](../worker/pages-access.mjs) valida a identidade. [Sessão e escopos](../app/crm/session.ts) verificam admin, conta, marca e acesso derivado da responsabilidade no CRM e na passagem. A [busca](../app/api/busca/route.ts) filtra pela autorização das entidades e marcas. A [API de arquivos editoriais](../app/api/conteudo/arquivo/route.ts) confere acesso aos arquivos. Use como referência o [guia de operação segura](operacao-segura.md).

| Fronteira | Decisão e verificação na etapa responsável |
| --- | --- |
| Navegação e UX | P02 preserva URLs, contexto, estado do formulário e retorno de foco. Validar a11y e mobile. A auditoria de lint do P01 registra avisos preexistentes. |
| Captura, arquivo e projetos | P03–P05 ainda precisam definir visibilidade privada e vínculos tipados. Testar autorização no servidor para cada ponta e impedir vazamento de títulos, contagens, previews e anexos em ambiente de teste. |
| Passagem e conversão | P06–P07 reutilizam eventos do CRM. Separar conversão por coorte de ocupação do Kanban e manter contato de reativação sob controle humano. |
| Conhecimento e conteúdo | P08–P11 preservam fonte, versões, marca, autorização, idempotência e operação sem IA obrigatória. Completar vínculos de contexto sem duplicar registros. |
| Relatórios e eficiência | P10 fornece o contrato de decisão PICO. P12 assume investigação, aprovação e exportação de relatório. P13 mantém custo, horas e rateio reconciliáveis com a origem. |
| Integrações e onboarding | P14 distingue onboarding de colaboradores das tarefas de atendimento que o CRM já cria. Verificar status real, menor privilégio, falhas e revogação. |

**Decisão de escopo.** Contrato permanente e mapa técnico entram no P01. O design system operacional, novas rotas e funcionalidades ficam nas suas entregas. O trabalho termina nesta documentação e na validação da base. Agentes autônomos, embeddings, assistente universal e grafo global não fazem parte do roteiro aprovado.

**Impacto e reversão.** A entrega altera AGENTS.md, este documento e um link no README. A reversão é o revert do commit documental, com efeito restrito às orientações e referências de navegação da documentação. Aplicação, schema, migrações e dados têm diff vazio frente à base.

## Verificações e aceite

Ambiente local isolado, Node.js `26.3.0` e npm `11.16.0`. As dependências reaproveitadas da cópia de restauração tinham o mesmo lockfile e passaram em `npm ls --depth=0`. As suítes com Wrangler e Miniflare usaram localhost, armazenamento temporário e provedores simulados. Elas foram repetidas com acesso à interface de loopback após a primeira execução retornar `EPERM` no sandbox. Os resultados abaixo são das execuções concluídas.

| Comando | Resultado observado |
| --- | --- |
| `npx --no-install tsc --noEmit` | Saída 0 |
| `npm run lint` | Saída 0, 0 erros e 16 avisos da base. Inclui texto alternativo e uso de imagens em Conteúdo, dependências de efeitos e imports sem uso |
| `npm run build:pages:upload` | Saída 0. Bundle para Pages gerado localmente. O Vinext relatou rotas que sua análise estática ainda não classifica |
| `node scripts/test-crm.mjs` | Saída 0. CRM, Visão geral, Carteira, Conteúdo e Biblioteca validados em jornadas com escopos e versões |
| `node scripts/test-integracoes.mjs` | Saída 0. Descoberta, paginação, falha parcial simulada do Radar, recuperação, vínculo e desconexão |
| `node scripts/check-pages.mjs dist/pages-upload` | Saída 0. Rotas, assets, migrações locais, acesso, autoria, busca e contrato Muse |
| `node scripts/test-biblioteca-fila.mjs` | Saída 0. Consumidores concorrentes, provedores simulados, conciliação e captura sem IA |
| `node scripts/test-biblioteca-ia.mjs` | Saída 0. Contratos, imagens, citações, custos e tratamento de fonte inválida com OpenAI e Claude simulados |

| Critério | Estado | Evidência |
| --- | --- | --- |
| A1 · Mapa confrontado com o código | Verificado tecnicamente | Rotas e fontes, camadas, dependências, permissões e riscos mapeados neste documento com links aos pontos de origem. |
| A2 · Contrato permanente | Verificado tecnicamente | [AGENTS.md](../AGENTS.md) registra filosofia, UX, compatibilidade, escopos, verificação e protocolo de entrega. |
| A3 · Baseline sem regressão introduzida | Verificado tecnicamente | Oito comandos concluídos com saída 0. O escopo documental preserva o código de aplicação e as migrações da base. |

**Estado do aceite.** Em validação para revisão humana. O P02 recebe o mapa e o contrato depois do aceite do P01.
