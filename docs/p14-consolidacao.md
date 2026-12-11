# P14 · Integrações, onboarding e validação final

O P14 reúne a Central de Integrações e as preferências do HUB. A página Hoje oferece uma primeira atividade para o colaborador e registra o progresso a partir das ações realizadas no produto. A [matriz de validação](p14-matriz-de-validacao.md) reconcilia os 205 itens do checklist original de 5 de dezembro de 2026. O escopo segue a página 17 do guia de arquitetura e os frames IMG-030 e IMG-031. [Referências do Figma](https://www.figma.com/design/CfVPLoIGf52epkXPHdg8ea/HUB-EBA-Projeto?node-id=13-1196)

## Integrações e acesso

- **Publicidade, Análise, Comunicação e Conhecimento** agrupam as conexões. A disponibilidade, as últimas coletas e o histórico vêm dos serviços persistidos. Para WhatsApp Business, a verificação do número tem significado diferente de uma coleta de dados.
- A conexão Meta oferece quatro etapas. O teste identifica os recursos disponíveis antes da confirmação. A credencial fica no cofre existente e o primeiro acesso bem-sucedido é registrado separadamente da sincronização. As fontes Google usam a autorização e o mapeamento por cliente existentes no Performance.
- Muse AI e IA da Biblioteca permanecem opcionais. O catálogo informa a presença de uma chave ativa do Muse e o estado da configuração dos provedores de IA. O cadastro manual continua disponível.
- A equipe administra concessões explícitas de administrador, marca e conta. A interface identifica acessos herdados de oportunidades, passagens comerciais e projetos. Concessões e revogações registram autor, alvo e momento. Cada rota continua aplicando as permissões do domínio.

## Preferências e primeiros passos

- Adaptive Lime é o tema disponível. Cada pessoa pode definir a página inicial, a densidade, até cinco atalhos e os tipos de aviso exibidos no HUB. Prazos, retornos, falhas e desvios usam dados das rotas com acesso autorizado.
- O papel do guia personaliza as atividades disponíveis. A página mantém uma ação principal e permite pular, retomar ou alternar entre papéis liberados para a pessoa. Capturas, projetos, interações, leituras, pautas, apontamentos e decisões já registrados podem completar etapas correspondentes.
- Planos, pautas, experimentos, sequências e checklists operacionais reutilizam modelos versionados. A configuração aponta para as fontes existentes dos critérios e limites no CRM, Performance e Execução.

## Jornadas verificadas em D1 local

| Jornada | Evidência reproduzível |
| --- | --- |
| Captura → projeto → ação | `node scripts/check-consolidacao-p14.mjs` verifica vínculo à captura, tarefa no projeto e avanço do guia por pessoa. |
| CRM → cliente → PICO | `node scripts/test-crm.mjs` e `node scripts/check-pages.mjs dist/pages-upload` verificam ganho, passagem ao mesmo cliente e registro no PICO. |
| Biblioteca → pauta → publicação | `node scripts/check-pages.mjs dist/pages-upload` acompanha o ID e a versão do material até a pauta publicada. |
| Radar → teste → aprendizado | `node scripts/check-radar-p11.mjs` cobre evidência de origem, experimento, conclusão, aprendizado e escopo. |
| Performance → decisão → tarefa | `node scripts/check-performance-p12.mjs` vincula o desvio investigado a uma decisão versionada, à ata e à tarefa na Execução. |
| Horas → rentabilidade | `node scripts/check-execucao-p13.mjs` verifica apontamentos, reconciliação, rateio e fechamento auditável. |

Execute também TypeScript, lint, `npm run build:pages:upload` e as regressões do workflow `hub-pages.yml`. Os testes de conectores usam respostas controladas de provedores externos. O aceite com uma pessoa recém-chegada e contas reais dos provedores requer uma sessão própria. As capturas e a verificação de teclado têm recorte documentado no PR.

### Aceite com um novo colaborador

Convide uma pessoa recém-chegada com acesso representativo. Peça que encontre a primeira atividade em Hoje, faça uma captura, retome o guia após pausá-lo e siga a próxima tarefa disponível para seu papel. Observe o fluxo sem orientar a navegação. Registre função, dispositivo, conclusão, pontos de hesitação e pedidos de ajuda. A matriz mantém esse item pendente até haver evidência da sessão.

## Publicação e reversão

1. Aprove o PR e confirme o ambiente, o ponto de recuperação do D1 e a lista de migrações pendentes. A `0029_consolidacao_configuracoes_onboarding.sql` adiciona três tabelas para preferências e progresso do guia, auditoria de acessos e modelos versionados.
2. Aplique e confirme a `0029` no D1 de produção. Calcule `node scripts/pages-release.mjs --schema-fingerprint` no commit revisado e confirme `HUB_D1_SCHEMA_SHA256` no environment `hub-production` antes da publicação do Pages. Siga o procedimento de [publicação](cloudflare-pages.md#lançamento-com-mudança-de-esquema).
3. Após o merge autorizado, publique somente no Pages e mantenha o Worker da Biblioteca desativado. No domínio canônico, confira configuração por papel, conexões, estados, teclado, desktop e mobile com uma sessão autorizada.
4. Se for preciso reverter, retorne ao último deploy saudável do Pages e preserve as tabelas aditivas. Concessões de acesso já efetuadas continuam valendo no esquema compartilhado. Revise-as pela trilha de auditoria se o incidente envolver permissões. O rollback do Pages preserva dados e vínculos existentes.
