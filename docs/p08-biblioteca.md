# P08 — Biblioteca Visual e conhecimento didático

O catálogo usa a rota `/conteudo?vista=biblioteca`, os mesmos IDs e os mesmos arquivos privados. Os atalhos do P04 preservam favoritos e recentes. Ler depois é guardado por pessoa, marca e material. Progresso, posição de leitura e checklist são guardados por pessoa e versão. O PDF aceita a página explicitamente, pois o leitor nativo não informa mudanças de página ao HUB. Coleções pessoais apontam para IDs e a seleção por projeto consulta os vínculos do P05.

Os blocos e o mapa do estudo ficam na versão do material. O rascunho é privado e usa revisão para proteger edições concorrentes. Publicar ou restaurar uma revisão cria uma versão nova do mesmo ID. Os materiais já publicados e os imports do Muse continuam legíveis através do contrato atual. Os envios privados, o editor e a publicação manual seguem operáveis com o Worker da Biblioteca desativado.

## Verificação e publicação

- `node scripts/check-pages.mjs dist/pages-upload` verifica a jornada da Biblioteca com Access simulado e D1 descartável. `node scripts/test-crm.mjs` cobre o CRM e a Biblioteca legada.
- Após aprovação, registrar o ponto de recuperação, aplicar e conferir `0024_biblioteca_didatica` e atualizar o fingerprint antes do merge. Publicar pelo Pages. Se necessário, voltar ao deploy anterior mantendo o esquema aditivo e os registros. [Runbook do Pages](cloudflare-pages.md)
- Registrar o aceite após verificar a versão de produção. [Ficha do P08](https://www.figma.com/design/CfVPLoIGf52epkXPHdg8ea/HUB-EBA-Projeto?node-id=13-640)
