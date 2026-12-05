# Fluxo de revisão no GitHub

O código do Observatório fica no repositório privado [projetos-eba/observatorio-eba](https://github.com/projetos-eba/observatorio-eba). Use `main` como referência para mudanças novas e consulte as PRs para recuperar decisões e verificações de cada entrega.

1. Confira o remoto e a branch. Atualize a referência de `origin/main` e crie a branch de trabalho a partir dela.

   ```sh
   git remote -v
   git fetch origin main
   git switch -c codex/nome-da-mudanca origin/main
   ```

2. Faça a alteração e rode as [verificações do projeto](../README.md#verificações). Na PR, descreva o que mudou, como revisar e se a entrega exige migração ou alteração operacional.
3. Envie a branch e abra a PR para `main`. Após revisão e merge, use o commit mesclado como referência para o build de produção.

O Pages deste projeto usa Direct Upload. O merge atualiza o código no GitHub. O [runbook do Cloudflare](cloudflare-pages.md) cobre a publicação e a conferência no domínio.
