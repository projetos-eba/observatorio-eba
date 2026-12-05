# Muse AI na Biblioteca Criativa

O Muse se conecta à Biblioteca Criativa da EBA Growth por HTTPS. A chave permite buscar resumos no acervo dessa marca e importar estudos pendentes de revisão. A administração da chave e a aprovação dos materiais usam a sessão do HUB.

## Conectar ao Muse

1. No HUB, entre como administrador e abra **Integrações → Muse AI · Biblioteca Criativa**. Gere uma chave e copie-a. O HUB exibe o valor apenas no momento da geração.
2. No Muse, peça para criar um **conector personalizado** para a Biblioteca Criativa do HUB EBA. Informe a URL base `https://hub.ebaagencia.com/api/knowledge` e a URL do contrato `https://hub.ebaagencia.com/api/knowledge/openapi.json`. Configure o cliente do conector para enviar `User-Agent: HUB-EBA-Muse-Connector/1.0` nas chamadas HTTPS. [Ajuda oficial do Muse](https://www.meta.com/en-gb/help/superintelligence/1687253048996149/) · [Browser Integrity Check no Pages](https://developers.cloudflare.com/pages/platform/known-issues/#browser-integrity-check-on-pages)
3. Quando o Muse pedir a credencial no fluxo seguro, escolha a autenticação **Bearer** e informe a chave do HUB. O cabeçalho enviado deve ter a forma `Authorization: Bearer <chave>`. Use o campo seguro do conector para guardar a chave.
4. Peça ao Muse para buscar um material por título ou código. Em seguida, cadastre um estudo de teste autorizado e confira se o Muse recebeu `201` com estado `pending_review`. A busca pelo ID devolvido confirma o cadastro.
5. No HUB, abra o material pelo **Histórico de importações** ou em **Hub de Conteúdo → Biblioteca Criativa**. Confira a fonte, o resumo e as demais seções. O administrador libera o uso em pautas e análises com **Aprovar material**.

Para interromper o acesso, revogue a chave no HUB e desconecte o conector nas configurações do Muse. Para trocar a credencial, gere outra após a revogação e atualize o conector. O histórico permanece associado aos materiais e à data de importação.

## Diagnosticar respostas 403

- `policy_denied` com `sentinel-policy` indica que o Muse bloqueou a saída da chamada. Confira o host, o caminho e o método na solicitação de aprovação do Muse e autorize a operação pontualmente.
- `403` com erro `1010` indica que o Cloudflare Pages barrou a assinatura do cliente antes de executar o Worker. Confira se o conector está enviando o `User-Agent` descritivo tanto na busca quanto na importação. A política do Access continua restrita às rotas documentadas. [Erro 1010 no Cloudflare](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1010/)
- `401` com `WWW-Authenticate: Bearer` e uma mensagem JSON de chave ausente, inválida ou revogada confirma que a chamada chegou à autenticação da API do HUB.

## Contrato e teste HTTP

| Operação | Método e rota | Resultado |
| --- | --- | --- |
| Buscar | `GET /api/knowledge/search` | Leitura paginada da Biblioteca da EBA Growth. Aceita `q`, `category`, `id`, `page` e `limit`. |
| Importar | `POST /api/knowledge/import` | Cria a primeira versão como `pending_review`. Exige JSON de até 128 KiB. |
| Contrato | `GET /api/knowledge/openapi.json` | Especificação pública OpenAPI 3.0.3. |

A busca devolve ID, título, categoria, versão, resumo e estado. `available` identifica materiais preexistentes sem revisão do Muse. `pending_review` e `approved` identificam o estado atual de uma importação. `next: true` indica que há outra página. Os materiais são cadastrados como `Estudo` no acervo e preservam a categoria enviada pelo Muse.

Use uma chave lida no terminal sem eco. Execute ambos os testes antes de rodar `unset EBA_MUSE_TOKEN`. O cadastro grava um material real no ambiente apontado por `EBA_MUSE_API`.

```sh
EBA_MUSE_API=https://hub.ebaagencia.com/api/knowledge
read -rs EBA_MUSE_TOKEN
curl --silent --show-error --fail-with-body \
  -H "Authorization: Bearer ${EBA_MUSE_TOKEN}" \
  "${EBA_MUSE_API}/search?q=roteiro&limit=5"

curl --silent --show-error --fail-with-body \
  -H "Authorization: Bearer ${EBA_MUSE_TOKEN}" \
  -H 'Content-Type: application/json' \
  --data-binary @- "${EBA_MUSE_API}/import" <<'JSON'
{
  "title": "Estrutura de um roteiro curto",
  "category": "Roteiro",
  "originalSource": "https://example.com/roteiros/estrutura",
  "quickSummary": "Uma pauta curta organiza uma abertura, uma ideia e um fechamento.",
  "didacticExplanation": "Escreva a ideia principal em uma frase e use cada cena para desenvolver essa ideia.",
  "mindMap": {
    "nodes": [{"id": "pauta", "label": "Pauta"}, {"id": "cena", "label": "Cena"}],
    "edges": [{"from": "pauta", "to": "cena", "label": "organiza"}]
  },
  "steps": ["Defina a ideia central.", "Escolha a cena que demonstra a ideia."],
  "examples": ["Comece pelo resultado e mostre como chegar a ele."],
  "practicalApplications": ["Planejamento de um vídeo curto."],
  "insights": ["Cada cena precisa justificar seu tempo no vídeo."],
  "tags": ["roteiro", "vídeo"],
  "relatedMaterials": []
}
JSON
unset EBA_MUSE_TOKEN
```

Título, categoria, fonte HTTPS, resumo e explicação são obrigatórios. As listas e o mapa são opcionais. Cada conexão do mapa referencia IDs de nós definidos no mesmo envio. Para relacionar materiais, use seus IDs obtidos pela busca. Campos desconhecidos, incluindo `status` e `brand`, são rejeitados.

Uma repetição do mesmo título e fonte retorna `409` com o ID do material existente. A comparação desconsidera diferenças de caixa, acentos e espaços no título, além de fragmentos, barra final e parâmetros comuns de rastreamento na URL. A primeira versão preserva a identidade usada na importação. Use busca por ID para confirmar o resultado após uma interrupção. `400` indica dados inválidos. `401` indica chave ausente, inválida ou revogada. `413` indica corpo acima do limite. `415` indica tipo de conteúdo incorreto.

## Publicar no Cloudflare Pages

1. No D1 de produção, aplique `0016_muse_biblioteca.sql` após `0015_biblioteca_criativa.sql` e as migrações anteriores. Faça o build e verifique o pacote com `node scripts/check-pages.mjs dist/pages-upload`, conforme o [runbook de publicação](cloudflare-pages.md).
2. Publique o Worker atualizado no domínio do HUB. Mantenha HTTPS obrigatório no domínio. No Cloudflare Zero Trust, configure **Bypass → Everyone** em aplicações *Self-hosted* com estes caminhos exatos do domínio `hub.ebaagencia.com`: `/api/knowledge/openapi.json`, `/api/knowledge/search` e `/api/knowledge/import`. O Worker recebe esses três caminhos sem login interativo e aplica a validação Bearer nas duas operações de dados. A página de Integrações, `/api/integracoes/muse` e as rotas internas da Biblioteca continuam sob a aplicação privada do HUB. [Políticas do Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/common-policies/#bypass-a-public-endpoint)
3. Em uma sessão sem login, verifique `200` no OpenAPI público e `401` em `/api/knowledge/search` sem chave. Confirme também o bloqueio da página de Integrações e de `/api/integracoes/muse`. Depois, use uma chave gerada pelo HUB para testar a conexão e confira `401` após revogá-la.
