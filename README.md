# Observatório EBA Growth

Workspace privado da EBA Aceleradora Digital. A equipe acompanha mídia paga e performance no Radar, conduz negociações no CRM e usa o Método PICO para ligar os resultados dos clientes a decisões e conteúdo. O ambiente de produção roda no [Hub da EBA](https://hub.ebaagencia.com/).

## Documentos canônicos

| Assunto | Guia |
| --- | --- |
| Áreas do produto e Método PICO | [Produto](docs/produto.md) |
| Fila, Funil, Kanban, vendas e passagem para atendimento | [CRM comercial](docs/crm-fase-1.md) |
| Ficha do cliente, medições, pauta e atas | [Clientes e plano PICO](docs/carteira-fase-2.md) · [P10](docs/p10-clientes-pico.md) |
| Radar, insights e experimentos | [P11](docs/p11-radar-experimentos.md) |
| Performance, investigações e relatórios | [P12](docs/p12-performance.md) |
| Execução, capacidade e rentabilidade | [P13](docs/p13-execucao-capacidade-rentabilidade.md) |
| Integrações, onboarding e validação final | [P14](docs/p14-consolidacao.md) · [Checklist de 205 itens](docs/p14-matriz-de-validacao.md) |
| Produção editorial, marca, atribuição e reaproveitamento | [Hub de Conteúdo](docs/hub-fase-3.md) |
| Conexões com Instagram, Meta Ads e WhatsApp | [Integrações](docs/integracoes-fase-4.md) |
| Conector Muse AI e Biblioteca Criativa | [Muse AI](docs/muse-ai.md) |
| Rotas, APIs, dados e ambientes | [Arquitetura](docs/arquitetura.md) |
| Contrato e fundação do segundo cérebro | [P01 · mapa de arquitetura e baseline](docs/p01-fundacao.md) |
| Design system e formulários | [P02 · decisões e verificação](docs/p02-design-system.md) |
| Captura, Caixa de entrada e Anotações | [P03 · decisões e verificação](docs/p03-meu-espaco.md) |
| Biblioteca Visual, estudos e mapa mental | [P08 · Biblioteca Visual](docs/p08-biblioteca.md) |
| Tipografia, cores e componentes | [Identidade visual](docs/identidade-visual.md) |
| Revisão de mudanças e merge | [Fluxo no GitHub](docs/publicar-no-github.md) |
| Migrações, build e deploy de produção | [Cloudflare Pages](docs/cloudflare-pages.md) |
| Escopos, credenciais e coleta agendada | [Operação segura](docs/operacao-segura.md) |

O [mapa original em PDF](docs/referencias/Mapa-de-evolucao-EBA.pdf) e sua [versão editável em Word](docs/referencias/Mapa-de-evolucao-EBA.docx) registram o planejamento inicial. Os guias acima descrevem os fluxos atuais. A branch `main` consolida o código revisado. A publicação no Cloudflare Pages é uma etapa própria.

## Ambiente local

Use Node.js 22.13 ou superior e npm. Em um clone com banco local vazio, execute da raiz do repositório:

```sh
(
  set -e
  npm run install:ci
  npm run build
  for migration in drizzle/*.sql; do
    node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js \
      d1 execute DB --local --config dist/server/wrangler.json \
      --persist-to .wrangler/state --file "$migration"
  done
  npm run dev
)
```

Abra o endereço indicado no terminal. O botão **Entrar** usa a identidade simulada na prévia local. Para retomar o trabalho com a mesma base, execute `npm run dev`. Se a base já existe e a atualização inclui mudanças de esquema, aplique apenas os arquivos SQL pendentes, na ordem, com o comando local acima. A pasta `.wrangler/state` guarda o D1 e os arquivos R2 da prévia.

## Verificações

```sh
npx --no-install tsc --noEmit
npm run lint
npm run build:pages:upload
node scripts/test-crm.mjs
node scripts/test-integracoes.mjs
node scripts/check-pages.mjs dist/pages-upload
```

Os testes integrados usam armazenamento temporário. O teste do CRM também cobre Clientes e Conteúdo. O de Integrações simula a Meta e o de Pages verifica a estrutura do pacote e o controle de acesso.
