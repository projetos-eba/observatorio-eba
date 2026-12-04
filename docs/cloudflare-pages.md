# Publicação no Cloudflare Pages

O projeto Pages `observatorio-eba` atende o [Hub da EBA](https://hub.ebaagencia.com/) em **Direct Upload**, com `main` como branch de produção. O merge no GitHub disponibiliza o commit para build. O deploy é feito separadamente pelo painel ou pelo Wrangler. [Documentação de Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)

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
