# Hub de Conteúdo da EBA

## Produção e memória de marca

Use **Hub de Conteúdo** para abrir o espaço da EBA Growth ou ativar o de uma conta ganha do CRM. Em **Marca e ativos**, registre as diretrizes e os ativos aprovados. As diretrizes podem valer para toda a marca ou para um objetivo, etapa PICO e canal específicos. Cada versão carrega sua data de revisão ou validade, seus direitos e seu comprovante.

A área **Marca e ativos** aceita JPG, PNG, WebP e PDF de até 15 MB. Para outros arquivos, cadastre um link HTTPS. Abra uma versão de ativo para ver seu comprovante, as peças que a usaram e as publicações associadas. Mantenha uma cópia da pasta local `.wrangler/state` para preservar metadados e arquivos em conjunto.

Crie um briefing no **Conteúdo** ou use **Criar briefing desta decisão** no Plano PICO de um cliente. A ficha editorial recebe a referência à decisão, seu próximo passo e a evidência registrada. Use o quadro para acompanhar a etapa e o calendário para conferir os prazos. Em **Revisão**, solicite ajustes ou aprove com um comprovante. A publicação conserva a versão aprovada, mesmo quando uma edição posterior volta para produção.

## Publicação, evidência e reaproveitamento

1. Na versão aprovada, use **Preparar publicação** para gerar o link identificado do site ou a mensagem de WhatsApp com referência. Preserve o código no formulário da página ou no registro do atendimento.
2. Depois que a peça for ao ar, confirme a data e registre o endereço publicado ou a evidência de publicação.
3. Registre o resultado confirmado pela origem usando o ID que identifica aquele evento. A planilha-modelo aceita `tipo;id_evento;data;fonte;codigo;valor_reais` e até 50 registros por arquivo. Use `Lead confirmado`, `Agendamento` ou `Venda` e datas no formato `AAAA-MM-DD`. Para vendas, o valor pode ficar em branco. Evite repetir um evento com outro ID.
4. Em **Vínculos pendentes**, recupere o código a partir da fonte e corrija o evento. A atualização conserva a autoria e a versão anterior. A comparação agrupa publicações pelo objetivo e considera os primeiros 30 dias, com janelas abertas exibidas à parte.
5. Escolha **Reaproveitar** a partir da evidência para criar um briefing com a hipótese de adaptação, origem e ativos elegíveis. Prepare um novo link ao publicar a derivação.

## Ambiente e validação

Use o [ambiente local do repositório](../README.md#ambiente-local) para preparar e testar peças. A publicação de fato ocorre no canal escolhido, com o link gerado no Hub. O [teste integrado](../README.md#verificações) usa banco e arquivos temporários.

## Biblioteca Criativa

Abra **Hub de Conteúdo → Biblioteca Visual**. Pesquise um código como F08 ou D13, abra a ficha e salve até cinco referências em **Minha pauta**. A seleção fica neste navegador, por perfil de acesso e marca. Use-a em uma pauta nova ou existente para guardar a versão de cada referência na peça da equipe. Em **Planejamento**, escolha um dia para abrir o formulário com o prazo e as referências já preenchidos. O **Guia passo a passo** leva do primeiro assunto à avaliação do resultado.

Em um roteiro, as variantes A e B compartilham cenas e falas. Vincule cada leitura de 24 horas ou sete dias à publicação e à fonte que a sustenta.

**Adicionar material** recebe links, PDFs de até 50 MiB e 200 páginas, e vídeos MP4/MOV de até 512 MiB e uma hora. Para retomar um envio interrompido, selecione novamente o mesmo arquivo no mesmo navegador. Páginas públicas e PDFs entram na fila de extração. Links sociais podem receber transcrição, nota e arquivo autorizado. A edição permite marcar segundos ou páginas e relacionar materiais. **Marca e ativos** oferece o atalho para usar uma versão existente como referência.

### Acervo inicial e conferência

O importador usa o leitor e o acervo da pasta de edição fornecida. Os arquivos completos ficam no R2 privado. Execute na raiz deste repositório, com o build e as migrações locais preparados conforme o README.

```sh
node scripts/import-biblioteca.mjs --source "$HOME/edicao_de_video"
node scripts/import-biblioteca.mjs --source "$HOME/edicao_de_video" --apply-local --verify-media
```

O primeiro comando emite o relatório. O segundo verifica os binários por SHA-256 e grava as referências no D1. Uma repetição conserva as edições feitas no HUB. Divergências de conteúdo no acervo de origem exigem revisar o registro indicado. Para conferir os status antigos, exporte o valor JSON de `eba-biblioteca-publicacoes-v1` do armazenamento da origem usada pelo app local. Um administrador pode revisar esse arquivo em **Adicionar material → Conferir progresso da grade local**. A conferência preserva o relato local e a publicação continua exigindo evidência no fluxo editorial.

### Processamento e IA

A fila persistente no D1 alimenta um consumidor. O FFmpeg extrai até seis quadros e uma faixa de áudio do intervalo escolhido. PDFs passam por extração de texto e OCR quando a página precisa dele. Título e trechos de artigos públicos são guardados por versão. O processo local de desenvolvimento consulta a fila a cada 15 segundos e usa o processador em loopback.

```sh
docker build -t eba-biblioteca-local worker/biblioteca
docker run --rm -d --name eba-biblioteca-media-local -p 127.0.0.1:4198:8080 eba-biblioteca-local
npm run dev
```

Em **Integrações → IA da Biblioteca Criativa**, um administrador testa a chave e define o teto mensal em dólares por provedor. **Ver estimativa** precede qualquer análise paga. A proposta referencia o material e a versão exibidos na evidência. O histórico permite abrir o resultado novamente. O limite é do workspace e considera execuções concorrentes. Custos exibidos são estimados a partir do uso, arredondados em centavos. A fatura do provedor é a referência financeira. Se o envio ficar incerto, o administrador confere a cobrança antes de liberar a reserva. Claude também pode usar a transcrição já obtida do mesmo intervalo com OpenAI.

### Publicação

Aplique a migração aditiva `0015_biblioteca_criativa.sql` após as anteriores. Configure o Worker dedicado a partir de `wrangler.biblioteca.jsonc`, verificando o banco e o nome físico do bucket privado usados pelo Pages. O Worker precisa da mesma chave de cofre `EBA_INTEGRATION_KEY` do HUB e de suporte a Cloudflare Containers. A integração com provedores começa desativada. A importação remota é uma etapa explícita do lançamento, com a configuração e o bucket de produção informados ao comando.

```sh
node scripts/import-biblioteca.mjs --source "$HOME/edicao_de_video" --apply-remote --config "$EBA_BIBLIOTECA_CONFIG" --bucket "$EBA_BIBLIOTECA_BUCKET" --verify-media
```

Verifique o fluxo de F08 em 00:28, os roteiros E07 e E08, o isolamento entre marcas e um PDF com página marcada. Para suspender chamadas pagas, desative o provedor na Central de Integrações. A edição manual e a consulta do acervo continuam disponíveis.
