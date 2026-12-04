# Arquitetura do Observatório

Vinext e React servem as páginas e as APIs. O Cloudflare Pages executa o Worker em modo avançado. O D1 guarda os dados operacionais e o R2 guarda os arquivos do Hub de Conteúdo.

| Área | Rotas | Persistência e comportamento |
| --- | --- | --- |
| Visão geral | `/` · `GET /api/visao-geral` | Agrega a carteira e a agenda por escopo. Os retornos e suas metas são pessoais, com configuração por semana. O parâmetro `semana`, quando informado, recebe a segunda-feira do período no fuso de São Paulo. |
| Radar | `/radar` · `/radar/fontes` · `/api/store` · `/api/sources` | Consulta React com grupos de notícias persistidos, relevância e histórico. As análises continuam disponíveis no fluxo existente. |
| CRM | `/crm` · `/api/crm` | Oportunidades, contatos, histórico, ganhos e passagens. O Kanban e o Funil usam os mesmos dados e as mesmas regras de acesso. |
| Clientes e PICO | `/carteira` · `/api/carteira` | Perfis, versões de medições e decisões, revisões e atas. As atas preservam a evidência que existia no fechamento. |
| Hub de Conteúdo | `/conteudo` · `/api/conteudo` · `/api/conteudo/arquivo` · `/api/knowledge/*` | Versões editoriais, ativos, publicações e materiais da Biblioteca Criativa no D1. Binários no R2 privado. A API externa do Muse é limitada à Biblioteca da EBA Growth. |
| Busca global | `/api/busca` | Clientes, oportunidades, decisões e conteúdos com os mesmos escopos dos módulos. O atalho é ⌘K ou Ctrl+K. |
| Execução | `/execucao` · `/api/execucao` | Kanban e capacidade por responsável. Tarefas de onboarding são incluídas no lote transacional da venda ganha. A margem mensal combina receita realizada, custo direto e horas de tarefas concluídas no mês. Alterações de valores exigem a revisão lida pelo formulário. |
| Performance | `/performance` · `/api/performance` | Indicadores por conta, recurso e período de origem. O comparativo abre com totais por fonte e consulta 30 campanhas por página sob demanda. Dados de Meta Ads existentes são vinculados ao cliente. Google Ads, GA4 e Search Console têm credenciais próprias criptografadas. |
| Experimentos | `/experimentos` · `/api/experimentos` | Hipótese, resultado e aprendizado usam os registros de teste do Radar. A busca paginada para vincular decisões inclui o histórico de contas autorizadas. |
| Integrações | `/integracoes` · `/api/integracoes` | Conexões, recursos, leituras, auditoria e histórico de coleta no D1. O Worker agendado usa o mesmo banco de produção. |

O Radar usa as coleções `records`, `tests`, `insights` e `settings`. `GET /api/store` devolve os registros persistidos e oferece histórico paginado. `PUT /api/store` valida os campos por coleção e recebe a revisão esperada. A primeira gravação usa revisão zero. Uma revisão desatualizada recebe HTTP 409.

## CRM e vínculos

- `GET /api/crm` devolve oportunidades, contatos, empresas, contas, atividades recentes e passagens permitidas. O histórico completo é paginado em `?historico=<id da oportunidade>`, com filtro opcional por tipo ou evento.
- `POST /api/crm` recebe ação, oportunidade, identificador do pedido e revisão esperada. A Jornada usa a ação `edit`, enviando apenas `values.stage`. O lote inclui a atividade com autoria, etapa e horário. Recibos idempotentes protegem retentativas. `PATCH /api/crm` edita o contato comparando os valores anteriores.
- Os valores comerciais ficam em centavos, em campos separados para mensalidade e valor pontual. Uma conta pode manter várias vendas e passagens. Uma decisão PICO pode referenciar a semana e a versão exatas de uma medição, e o briefing preserva o vínculo com a decisão.
- Veja as rotas de navegação e os atalhos compatíveis nos guias de [CRM](crm-fase-1.md#links-e-verificação) e [Clientes](carteira-fase-2.md#reunião-e-importação).

## Ambientes e acesso

A prévia usa D1 e R2 locais em `.wrangler/state` e identidade simulada. Produção usa o projeto `observatorio-eba` no Pages. `worker/pages-access.mjs` valida a identidade do Cloudflare Access. Os escopos no D1 limitam a leitura e a escrita de CRM, Clientes, Radar, Conteúdo e Integrações.

O esquema fica em `db/schema.ts` e a sequência de migrações em `drizzle/`. O [runbook de produção](cloudflare-pages.md) descreve como verificar o esquema e publicar. O [guia de operação segura](operacao-segura.md) detalha escopos e credenciais.

O Muse usa uma chave Bearer aleatória de 256 bits, armazenada como SHA-256 em `creative_muse_keys`. O Worker do Pages encaminha somente os caminhos e métodos externos previstos sem identidade do workspace. O D1 grava o material e o estado inicial em `creative_materials`. A chave primária do registro inicial impede cadastros duplicados mesmo sob concorrência. A aprovação cria uma nova versão com a autoria da revisão. O card administrativo lê o histórico a partir das versões dos materiais. [Conectar ao Muse AI](muse-ai.md)
