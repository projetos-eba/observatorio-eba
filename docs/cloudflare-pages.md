# Publicação no Cloudflare Pages

O projeto Pages `observatorio-eba` atende o [Hub da EBA](https://hub.ebaagencia.com/) em **Direct Upload**, com `main` como branch de produção. O GitHub Actions usa o Wrangler para publicar o pacote verificado. O painel também permite publicar e reverter manualmente. [Direct Upload com CI](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/)

## Publicação automática pelo GitHub Actions

O workflow [HUB EBA · Pages](../.github/workflows/hub-pages.yml) verifica os PRs com build e testes em armazenamento temporário. Depois do merge em **main**, publica o mesmo pacote testado via Wrangler no projeto Pages existente. O job confirma que o SHA veio de um PR mesclado, confere se continua na main e publica um deploy de produção por vez. A execução em PR roda sem credenciais de produção.

O environment **hub-production** deve aceitar deployments somente da branch **main**. Configure o secret CLOUDFLARE_API_TOKEN com um token dedicado à conta do HUB, com **Account → Cloudflare Pages → Edit**. Configure as variáveis CLOUDFLARE_ACCOUNT_ID e HUB_D1_SCHEMA_SHA256 nesse environment. Permissões para D1, R2, Workers, DNS ou Access não são necessárias para o token de publicação. Cadastre o valor do token diretamente no environment e acompanhe sua expiração.

O job confere o domínio canônico, os bindings de D1 e R2, a presença das variáveis do Access e a configuração de falha fechada. O Wrangler recebe o bundle e o SHA sem um arquivo de configuração de deploy. Os ajustes de produção continuam administrados no painel do Cloudflare. O fluxo não aplica migrações, não sincroniza dados nem publica os Workers agendados.

### Lançamento com mudança de esquema

O deploy fica bloqueado quando mudar o conteúdo versionado em drizzle/ ou db/schema.ts. Na revisão do lançamento, confirme a compatibilidade entre o código ativo, o código novo e a migração. Use mudanças aditivas e verifique o ponto de recuperação no D1 antes de aplicá-las. Use os comandos em [Antes do deploy](#antes-do-deploy) para aplicar e confirmar as migrações em uma operação separada.

Com o esquema confirmado em produção e o commit revisado no checkout, atualize a variável HUB_D1_SCHEMA_SHA256. Obtenha o valor com:

    node scripts/pages-release.mjs --schema-fingerprint

Após atualizar a variável, reexecute o workflow de main se ele já tiver sido bloqueado. Use a execução mais recente e confira o SHA canônico no Cloudflare.

### Verificação e reversão

O job compara o SHA com o deploy canônico informado pela API do Pages e verifica de fora que a página inicial e /api/crm continuam protegidas pelo Cloudflare Access. Os fluxos autenticados, escopos e integrações são testados localmente com fixtures. Depois de uma mudança sensível, confira também os fluxos afetados com sua sessão no domínio.

Se o domínio passar a responder de forma incompatível com o Access, o job só tenta reverter quando o deploy com falha continua canônico. Se a verificação falhar por indisponibilidade de rede ou a API não confirmar o resultado, confira o deploy em **Workers & Pages → observatorio-eba → Deployments**. Use **Rollback to this deployment** no deploy saudável. A reversão do Pages troca o pacote da aplicação e preserva os recursos vinculados. Confirme a compatibilidade do esquema já aplicado antes de reverter.

Para interromper publicações automáticas durante um incidente, desabilite o workflow **HUB EBA · Pages** na aba **Actions**. Os procedimentos abaixo continuam disponíveis para uma publicação manual revisada.

## Antes do deploy

1. Confirme o commit revisado que será publicado. No fluxo normal, use a versão mesclada na `main`.
2. Confirme os bindings de produção em **Settings**. `DB` aponta para `observatorio-eba-producao` e `BUCKET` para o R2 privado do Hub. Mantenha `nodejs_compat`, a configuração **Fail closed** e as variáveis do Access.
3. Consulte as migrações pendentes do D1 de produção. O arquivo `wrangler.sync.jsonc` já aponta para esse banco e para `drizzle/`.

   ```sh
   npx --no-install wrangler d1 migrations list observatorio-eba-producao \
     --remote --config wrangler.sync.jsonc
   ```

   Se a release exigir mudança de esquema, confirme o banco, a lista e o ponto de recuperação. Aplique as migrações pendentes antes de publicar o código que depende delas.

   ```sh
   npx --no-install wrangler d1 migrations apply observatorio-eba-producao \
     --remote --config wrangler.sync.jsonc
   ```

A migração `0007_funil_e_passagem.sql` adiciona os campos de etapa, agendamento e proposta, além do índice de período. Ela foi aplicada e registrada no D1 de produção no lançamento do Funil. Confira `d1_migrations` e o esquema antes de repetir qualquer instrução manual. [Referência de migrações do D1](https://developers.cloudflare.com/d1/reference/migrations/)

## Publicar pelo painel

Na raiz do checkout do commit selecionado, use o Node indicado no [README](../README.md#ambiente-local).

```sh
npm run install:ci
npm run build:pages:upload
node scripts/check-pages.mjs dist/pages-upload

release=$(git rev-parse --short HEAD)
(cd dist/pages-upload && zip -rq -FS "../observatorio-eba-pages-$release.zip" .)
unzip -tq "dist/observatorio-eba-pages-$release.zip"
```

Em **Workers & Pages → observatorio-eba → Deployments**, clique em **Create deployment**, selecione **Production** e envie o ZIP de `dist/`. Aguarde o upload e clique em **Save and deploy**. O ZIP contém os assets e o arquivo único `_worker.js` do modo avançado.

## Publicar pelo Wrangler

Use uma sessão com acesso ao Pages. A gestão de migrações exige acesso ao D1. Se o Wrangler acusar escopo insuficiente, renove a sessão com o acesso apropriado ou use o painel autenticado. O comando `wrangler pages download config observatorio-eba` exporta a configuração do projeto. Use uma cópia local chamada `wrangler.pages.jsonc`, na raiz, com os bindings de produção e `pages_build_output_dir` apontando para `./dist/pages`. Mantenha os segredos no painel.

```sh
npm run build:pages
node scripts/check-pages.mjs dist/pages
npx --no-install wrangler pages deploy dist/pages \
  --project-name observatorio-eba --branch main --no-bundle \
  --config wrangler.pages.jsonc
```

## Conferir no domínio

- Confirme o sucesso em **Deployments** e abra o domínio autenticado. Faça os cliques pelo menu até **CRM → Jornada → Vendas concluídas** e **Clientes**. Confira também o Radar, o Hub de Conteúdo e Integrações.
- Em mudança visual, verifique a versão entregue no domínio. Estilos compartilhados que precisam acompanhar o build ficam no CSS versionado de `app/globals.css`. Uma folha estática servida de cache pode atrasar a aparência nova mesmo com o deploy concluído.
- Em sessão sem login, confirme o redirecionamento ao Access ou o bloqueio. Se a nova publicação falhar na verificação, confira o deploy anterior no Pages e a compatibilidade com o esquema antes de restaurá-lo.

## Configuração inicial e recuperação

Para provisionar o ambiente, vincule o subdomínio em **Custom domains** e configure a aplicação *Self-hosted* no Cloudflare Access com a política da equipe. Defina `EBA_ACCESS_ISSUER` como a URL completa do domínio da equipe no Access e `EBA_ACCESS_AUDIENCE` como o AUD da aplicação. A entrada do Worker valida identidade e redireciona os endereços auxiliares para o domínio canônico.

Crie os bindings de produção e aplique a sequência de migrações pelo Wrangler. A transferência de dados a partir da prévia exige mapear identidades e arquivos. Em ambientes com conexões ativas, preserve o secret `EBA_INTEGRATION_KEY` entre deploys e use o mesmo valor no Worker agendado. Veja o [guia de operação segura](operacao-segura.md).
