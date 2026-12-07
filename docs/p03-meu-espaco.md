# P03 · Captura universal, Caixa de entrada e Anotações

Implementado sobre `f2bef74` em uma branch dedicada. A prévia usa o Worker empacotado do Cloudflare Pages, D1 e R2 descartáveis e usuários de teste. O aceite está em revisão local.

## Decisões

- A captura aceita texto, endereço ou arquivo, com tipo, cliente e tags opcionais. O formulário recupera rascunhos por pessoa no IndexedDB, inclusive os arquivos escolhidos. A captura global usa ⌘/Ctrl + Shift + Enter e pode ser desativada no navegador. O atalho Adicionar tarefa de Hoje abre diretamente o fluxo de Execução.
- A Caixa de entrada oferece busca, filtros de tipo e data, ordenação, arquivamento reversível e acesso à captura original após a organização. A lista e o detalhe são privados ao autor. Caixa de entrada e Anotações reaproveitam a variante com glow branco e o asset de onda do Pulso da semana. A mesma variante atende os quadros de entrada da Biblioteca e do Guia do Hub de Conteúdo.
- Converter em nota preserva o corpo, tags, anexos e, quando autorizado, o cliente. Tarefa, estudo e pauta usam os serviços de Execução e Conteúdo. O formulário explicita o conteúdo que segue ao destino e a origem continua na Caixa. Uma tentativa repetida usa o mesmo identificador de destino.
- Hoje mantém os seis cartões originais. A captura global fica no cabeçalho, com Caixa de entrada e Anotações na navegação principal. CRM comercial, Clientes e Hub de Conteúdo exibem os links internos assim que o módulo é aberto.
- Anotações tem busca, lista e grade, tags, fixadas e favoritas. O editor usa cartões por seção, modelos, links, imagens, anexos e checklist. O menu Nova anotação abre em uma camada acima da busca. Cada bloco reúne reordenação e exclusão em um menu acionável por teclado e toque. É possível desfazer a exclusão mais recente enquanto o editor está aberto. O painel Contexto reúne cliente, origem e compartilhamento. O modo foco recolhe o painel para dar espaço à escrita.
- Só o autor edita a nota e escolhe membros da EBA com leitura. O servidor resolve os vínculos com a visibilidade de quem consulta e protege os arquivos no R2 privado. Fixar e favoritar são preferências pessoais. O editor conserva o rascunho ao receber uma falha ou conflito de revisão.

## Lixeira e armazenamento

Anotações, capturas e materiais têm a opção **Mover para a Lixeira** na lista e na ficha. O autor restaura ou exclui seus itens pessoais. Administradores gerenciam os materiais compartilhados. A confirmação mostra o efeito sobre os arquivos e informa quando há vínculos editoriais a resolver.

A [migração 0019](../drizzle/0019_exclusao_definitiva.sql) registra a operação e os arquivos candidatos no D1 para permitir a retomada após uma falha. A remoção do R2 preserva objetos ainda referenciados, inclusive em versões antigas e itens restauráveis. O [guia de operação](operacao-segura.md#lixeira-do-workspace) descreve a ordem de publicação do Worker da Biblioteca e do Pages.

## Evidências locais

| Critério | Verificação |
| --- | --- |
| Captura até o destino | O teste do pacote confirma entrada sem tipo, filtros, anexos privados, arquivamento, restauração e conversão em nota, tarefa, estudo e pauta. Exercita concorrência e repetição da mesma solicitação. |
| Acesso e continuidade | O teste confirma revisões, proteção do original, revogação do compartilhamento e preferência particular. Um vínculo não autorizado fica fora da resposta ao leitor. |
| Teclado e toque | Chrome confirma foco no campo principal, atalho de abertura, Esc, recuperação e envio por teclado. O layout foi exercitado a 320, 390, 780, 1024 e 1440 px com toque emulado nas larguras menores. O editor gravou um título a 390 px e confirmou o valor após recarregar. Um teste bloqueou a requisição de gravação, confirmou a mensagem de falha e salvou após retentar. |
| Revisão de interface | O Chrome conferiu os seis cartões e a captura no topo. Em 320, 390 e 1440 px, o menu de modelos recebeu cliques na área sobreposta à busca. Foram testados foco, inclusão de bloco e item, checklist, reordenação, exclusão, desfazer e persistência após recarregar. |
| Quadro principal | O Chrome comparou o asset e o glow branco de Anotações e Caixa de entrada com os do Pulso da semana. Os quadros da Biblioteca e do Guia também foram conferidos. |
| Lixeira e R2 | Testes locais cobriram visibilidade por autor, restauração, requisições concorrentes, bloqueio por vínculo, exclusão de anexos e transcrições, preservação de mídia compartilhada e retomada depois de uma falha simulada. No Chrome, os fluxos foram exercitados com teclado a 1440 px e toque emulado a 390 px. |
| Compatibilidade | ESLint com 16 avisos preexistentes, TypeScript, build Pages, testes do pacote, CRM, Integrações, Biblioteca, Lixeira e validação do fluxo de publicação. |

## Dados e reversão

A [migração 0018](../drizzle/0018_meu_espaco.sql) cria as tabelas do Meu espaço sem alterar as tabelas preexistentes. Os arquivos usam objetos privados no R2. As tarefas, estudos e pautas resultantes são registros dos módulos que os recebem.

Depois da revisão, siga o [procedimento de esquema do Pages](cloudflare-pages.md#lançamento-com-mudança-de-esquema) para validar o ponto de recuperação, aplicar a migração e atualizar `HUB_D1_SCHEMA_SHA256` antes da publicação. Em caso de reversão, reative o pacote anterior e preserve as tabelas e os objetos do P03 para uma retomada posterior.

O aceite final depende de revisão do PR e confirmação com sessão autenticada em produção. A ficha do Figma recebe as evidências após essa confirmação.
