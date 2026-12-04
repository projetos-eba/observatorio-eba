# Central de Integrações da EBA

A central em `/integracoes` usa a sessão do workspace. Administradores testam e gerenciam credenciais. A equipe com acesso à marca EBA Growth pode consultar as integrações. Selecione o app, siga as instruções na tela, confira o resultado do teste e confirme o recurso. Use **Trocar credencial** para renovar ou escolher outro recurso. **Desconectar** remove a credencial desta instalação. As leituras anteriores continuam disponíveis pelo seletor de recursos.

## Conexões

- **Instagram.** Use um perfil profissional e um token do Instagram Login com `instagram_business_basic`. Depois de conectar, rode **Atualizar agora** para trazer os posts. Vincule o post à publicação de Instagram correspondente no Hub para consultar curtidas e comentários ao lado da publicação.
- **Meta Ads.** Use o token com `ads_read` e acesso à conta de anúncios. Para validar um recurso diretamente, informe o ID numérico da conta, com ou sem `act_`. O relatório usa 30 dias completos no fuso da conta e mantém a moeda original. Compare um dia com o Gerenciador de Anúncios usando o mesmo recorte de conta e campanha.
- **WhatsApp Business.** Use o ID da conta WhatsApp Business e um token autorizado a consultar seus números. Selecione o número da EBA. Para usar os atalhos de conversa, confirme no Hub uma publicação com esse número como destino. A ficha da publicação já pode receber o agendamento ou a venda confirmada com a referência preservada pelo atendimento.

As instruções de cada app têm links para a documentação oficial. O painel distingue credencial expirada, acesso recusado, limitação temporária e falha de comunicação.

## Coleta e armazenamento

Instagram e Meta Ads têm coleta agendada e o botão **Atualizar agora** para consulta sob demanda. Na prévia local, o agendador roda enquanto o servidor de desenvolvimento está em execução. Em produção, a coleta depende do [Worker agendado](operacao-segura.md#worker-agendado).

As credenciais são cifradas no D1. A prévia guarda a chave em `.sites-runtime/integracoes.key`. Preserve-a separadamente ao fazer backup do ambiente local. Uma cópia do banco sem a chave correspondente exige reconectar os apps. Use o formulário de credencial da central.

O [README](../README.md#verificações) contém o comando de teste com respostas simuladas da Meta.

## Google Ads, GA4 e Search Console

Em **Integrações → Google Ads, GA4 e Search Console → Configuração da agência**, abra o guia para configurar um projeto da EBA no Google Cloud. No mesmo projeto, ative Google Ads API, Google Analytics Admin API, Google Analytics Data API e Google Search Console API. Em **Google Auth Platform**, configure o consentimento e crie um cliente OAuth do tipo Aplicativo da Web com o retorno `https://hub.ebaagencia.com/api/performance/google/callback`. Use público interno se o projeto estiver na organização Google Workspace e os autorizadores forem usuários dessa organização. Em teste externo, adicione o e-mail da EBA à lista de teste e considere a validade de sete dias da autorização. Para contas reais de Ads, solicite acesso Explorer ou superior no painel da API do próprio projeto.

Cadastre o e-mail oficial da EBA, o ID e o segredo na tela do Hub. O Pages e o Worker leem a configuração do D1 e usam a mesma `EBA_INTEGRATION_KEY` já provisionada para descriptografá-la. Aplique a migração `0014_google_agencia.sql` antes de atualizar a aplicação e o Worker. Autorizações legadas continuam disponíveis com suas credenciais de origem até a reconexão.

Antes de conectar, abra **Como pedir acesso ao cliente** no serviço escolhido. No Google Ads, a EBA pede o ID da conta e envia o pedido de vínculo pelo MCC, que o cliente aprova na própria conta. No GA4, o cliente adiciona o e-mail da EBA como Leitor na propriedade. No Search Console, adiciona o e-mail como Usuário restrito. O Hub fornece uma mensagem pronta para copiar.

Em **Contas dos clientes**, selecione um cliente e um serviço. Autorize o serviço com o e-mail oficial da EBA na primeira vez. Selecione a conta ou propriedade do cliente e clique em **Vincular e importar**. Para vincular outro cliente no mesmo serviço, basta selecioná-lo e escolher sua conta na lista. A fila importa 90 dias em 13 janelas, começando pelas mais recentes. O histórico continua disponível ao desconectar a fonte. Se o Google revogar a autorização da agência, autorize novamente o serviço. Se o acesso a uma conta for removido, solicite-o ao cliente e atualize a lista.

Campanhas e investimentos são exibidos por cliente, com os valores separados por moeda. A série diária distingue dias sem leitura de valores iguais a zero. A avaliação de anomalias usa a mediana e o desvio absoluto mediano das leituras do mesmo dia da semana, com no mínimo quatro observações nas oito semanas anteriores. O Copiloto consulta dados gravados no Hub e informa o período e a fonte de cada valor.

O Worker consulta as fontes do Radar a cada hora e registra a origem e a disponibilidade por feed. Em caso de falha parcial, uma execução posterior na mesma hora tenta apenas as fontes indisponíveis. O histórico fica em **Radar → Novidades**.
