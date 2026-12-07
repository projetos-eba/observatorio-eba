# Permissões e coleta em produção

## Permissões

O Cloudflare Access controla o login. O D1 controla os registros que a pessoa pode acessar depois de entrar. A equipe existente é identificada pelo ID autenticado salvo em `crm_members`. As permissões explícitas ficam em `workspace_permissions`. No provisionamento, siga as [migrações de produção](cloudflare-pages.md#antes-do-deploy) e conceda o escopo de administrador ao titular do workspace pelo ID autenticado.

| Escopo | Valor em `target` | Acesso |
| --- | --- | --- |
| `admin` | String vazia | Workspace inteiro, credenciais dos provedores, trilha de auditoria e fechamento da pauta geral |
| `account` | ID em `crm_companies.id` | CRM e Carteira da conta, além do espaço editorial da marca vinculada |
| `brand` | `eba` ou `conta:<id da empresa>` | Espaço editorial da marca. Para EBA Growth, também Radar e leitura das Integrações |

O responsável atual do CRM e o responsável da passagem de venda também têm acesso à conta correspondente. Ao remover o acesso de alguém, revise as atribuições no CRM e os escopos explícitos. Uma permissão de marca de cliente não concede acesso ao CRM ou às decisões PICO da conta. O acesso de edição de um contato compartilhado exige acesso a todas as oportunidades que usam esse cadastro.

Ao registrar uma concessão, use o ID da pessoa em `member`, o ID do administrador em `grantedBy` e o horário UTC em `grantedAt`. As mudanças de conexão, troca de credencial e desconexão são auditadas com autor, horário e recurso. Os tokens não entram na trilha.

## Worker agendado

O projeto `observatorio-eba-integracoes` usa [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) e não tem rota HTTP. Use a configuração `wrangler.sync.jsonc` para implantar o código com o binding `DB` no banco de produção e agendamento a cada 15 minutos.

```sh
npx wrangler deploy --config wrangler.sync.jsonc
npx wrangler secret put EBA_INTEGRATION_KEY --config wrangler.sync.jsonc
```

O secret `EBA_INTEGRATION_KEY` usa 32 bytes em 64 caracteres hexadecimais e precisa ter o mesmo valor no Pages e no Worker. Preserve a chave vigente quando houver conexões. Uma chave nova não abre credenciais criptografadas com a anterior. O agendador tenta a coleta a partir das 8h em São Paulo. Com uma coleta bem-sucedida no dia, ignora novas tentativas do mesmo provedor. O WhatsApp Business tem verificação de acesso, enquanto Instagram e Meta Ads têm coleta de métricas.

Na Central, confira a última coleta bem-sucedida e as mensagens de erro ou credencial expirada. Depois das 9h, uma conexão sem sucesso naquele dia mostra atraso. Limites dos provedores e falhas temporárias entram na próxima tentativa elegível. A interface mostra os alertas no painel.


A mesma rotina coleta os feeds do Radar uma vez por hora, registra indisponibilidades isoladas e prepara a revisão da semana anterior por cliente. Uma revisão com fontes pendentes é assinalada como parcial e fica elegível para recomposição após uma hora. As fontes Google são sincronizadas diariamente. Quando uma coleta Google falha, as leituras anteriores permanecem disponíveis e a tentativa fica elegível novamente após duas horas.

Em Performance, vincule cada recurso ao cliente certo. Uma fonte ligada à conta fica disponível para quem tem acesso àquela conta. Use credenciais OAuth com renovação e os escopos `https://www.googleapis.com/auth/adwords`, `https://www.googleapis.com/auth/analytics.readonly` ou `https://www.googleapis.com/auth/webmasters.readonly`, conforme o provedor. O Google Ads requer também um token de desenvolvedor e, para acesso por conta administradora, o ID dessa conta. A leitura mostra os dias disponíveis em cada fonte, com a atribuição e o calendário do provedor. A projeção depende de cobertura contínua desde o início do trimestre.

## Lixeira do workspace

O autor acessa a **Lixeira** pela Caixa de entrada ou por Anotações e pode gerenciar os próprios itens. Administradores também acessam os itens compartilhados do workspace pela Visão geral, Clientes ou Hub de Conteúdo. A confirmação na ficha envia o item para a Lixeira. A restauração devolve o registro às rotinas com as mesmas versões e vínculos. Os eventos registram o responsável e o horário, e os itens ficam disponíveis até a restauração ou a exclusão definitiva, quando aplicável. Ativos de Marca seguem seu fluxo de versões.

Clientes na Lixeira ficam fora das filas e indicadores ativos. O histórico da ficha dá acesso às tarefas, aos valores e à performance da conta. As fontes próprias do cliente voltam a ficar elegíveis para coleta quando ele é restaurado. Credenciais compartilhadas continuam disponíveis para as outras contas. Conteúdos e materiais arquivados individualmente aguardam restauração própria.

A migração `0017_lixeira_recuperavel.sql` adiciona o histórico da Lixeira e as proteções de escrita. Aplique-a antes de publicar o Pages, o Worker de Integrações e o Worker da Biblioteca. Durante a atualização, mantenha `EBA_TRASH_ENABLED=0` no Pages. A ausência da variável também mantém as ações pausadas. O valor também permite suspender ações da Lixeira em caso de incidente, mantendo as proteções e os estados gravados. Restaure o valor `1` para habilitar as ações. A suíte local `node scripts/test-lixeira.mjs` usa um banco temporário e provedores simulados.

A exclusão definitiva exige confirmação e está disponível para anotações, capturas e materiais da Biblioteca. Uma captura e seus destinos têm ciclos de vida separados. A operação verifica os vínculos editoriais antes de excluir um material e mantém arquivos ainda usados em outras versões ou registros. As referências a ativos da Marca continuam sob a gestão da Marca.

O D1 remove o conteúdo e guarda a solicitação e os identificadores necessários para evitar reuso e retomar a limpeza. O R2 remove os anexos e objetos de origem verificada elegíveis para exclusão. Quando a confirmação dos arquivos falha, **Retomar limpeza** repete a etapa de forma idempotente. O registro de auditoria final conserva identificadores, autor e horário, sem título ou corpo. As exclusões são iniciadas manualmente.

Para publicar, mantenha `EBA_TRASH_ENABLED=0`, aplique a migração `0019_exclusao_definitiva.sql`, atualize o Worker da Biblioteca, aguarde os trabalhos anteriores à atualização saírem de execução e publique o Pages com o esquema verificado. Habilite as ações após conferir os dois serviços. Um rollback de código preserva as tabelas e os registros de limpezas pendentes. Confirme o ponto de recuperação antes do lançamento. O rollback da aplicação não recria arquivos removidos do R2.
