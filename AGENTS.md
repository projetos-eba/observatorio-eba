# HUB EBA — contrato de produto e engenharia

O HUB EBA é o segundo cérebro pessoal e empresarial da equipe. A experiência liga captura, organização, aprendizado, planejamento, execução e avaliação. Preserve o contexto entre essas ações e favoreça regras, cálculos, templates e eventos explicáveis. A IA generativa é complementar e os fluxos essenciais devem funcionar sem ela.

## Antes de alterar

- Leia o prompt PXX solicitado, confirme os pré-requisitos e confronte o guia com o código atual. Identifique rotas, componentes, dados, integrações, permissões e testes afetados. Registre as lacunas e a estratégia.
- Execute um prompt por vez em branch específica, com mudanças pequenas e reversíveis. Verifique o aceite antes de avançar. O [mapa da fundação](docs/p01-fundacao.md) distingue a navegação lógica das rotas disponíveis e referencia o código que sustenta cada decisão.
- Use os guias versionados do [README](README.md#documentos-canônicos) e os registros de execução para verificar o estado real. Checklists e mockups orientam o trabalho. Valores, KPIs e permissões exibidos em mockups são ilustrativos.

## Produto e experiência

- Siga o [Adaptive Lime](docs/identidade-visual.md#adaptive-lime). Use tokens semânticos, superfícies compartilhadas e componentes existentes. Reserve a iluminação lima para destaques, use grafite nas áreas de trabalho e verifique contraste WCAG 2.2 AA, foco, responsividade e estados de interação.
- Use `AccentSurface` para o quadro principal de cada página que tiver um. Use arte nas superfícies de entrada e descoberta e `tone="quiet"` nos quadros operacionais.
- Use linguagem simples, uma ação principal por contexto e divulgação progressiva. Antes do aceite, verifique se a pessoa entende para que serve a tela, encontra a ação principal e sabe qual é o próximo passo.
- Preserve contexto, dados digitados, rascunhos e retomada. Use captura rápida, drawer contextual ou wizard conforme a complexidade do trabalho. Dê orientação nos estados vazios, feedback de carregamento e salvamento e uma forma de recuperar erros.
- Valide teclado, foco visível e retorno de foco, rótulos, contraste, mobile e alternativas ao arraste quando aplicáveis. Inclua cards, indicadores e etapas quando houver utilidade comprovável.
- Trabalhe com os cinco grupos lógicos Meu espaço, Negócios, Operação, Conhecimento e Configurações. Use abas, drawers e visualizações quando representarem uma entidade existente. Preserve URLs e IDs que já sustentam o fluxo do usuário.

## Domínio, dados e segurança

- Preserve a stack, as fontes de verdade, os registros e as integrações existentes. Projete vínculos tipados com IDs estáveis. Cliente e projeto podem reunir contexto de outros domínios sem copiar o registro canônico.
- Reutilize componentes, serviços e regras do domínio. Prefira composição e responsabilidade única. Mantenha cálculos e regras de negócio fora da interface. Use state machine, strategy ou adapter quando a complexidade justificar.
- Valide entradas e autorização no servidor. Aplique escopo de workspace, marca, conta e visibilidade privada em rotas, relações, pesquisa e agregações. Proteja credenciais e dados pessoais em logs, respostas e índices.
- Quando houver mudança de dados, use migrações aditivas com plano de reversão e preserve autoria, histórico, versões, concorrência e idempotência. Mantenha integrações de IA como opcionais. Agentes autônomos, embeddings, assistente universal e grafo global ficam para decisões futuras de produto.

## Verificação e entrega

- Rode lint, TypeScript, build e testes aplicáveis de unidade, integração e jornada. Use fixtures, dados locais e provedores simulados quando disponíveis. Revise acesso, dados, migrações, acessibilidade e recuperação. Registre os comandos, os resultados reais e o ambiente.
- Ao fechar o prompt, informe mudanças e arquivos, decisões e impacto nos dados, estratégia de rollback, resultado e evidência de cada critério, testes, riscos pendentes e próximo prompt. Atualize o registro do projeto. Quando houver bloqueio, preserve a versão funcional e registre condição de retomada.
- Submeta mudanças à revisão explícita antes de merge ou deploy em produção.
- Deixe o merge dos pull requests a cargo do responsável pelo repositório.
