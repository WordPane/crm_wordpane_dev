# Google Agenda e Google Meet

Cada integrante conecta sua conta Google pela Agenda do CRM. O evento é criado no calendário principal de quem agenda a reunião. O responsável operacional escolhido no CRM pode ser outra pessoa.

## Configuração do aplicativo

1. Abra o projeto da organização no Google Cloud e ative a **Google Calendar API**.
2. Em **Google Auth Platform**, configure a tela de consentimento e o público. Em aplicativos externos no modo de teste, inclua as contas que farão a homologação entre os usuários de teste.
3. Crie um cliente OAuth do tipo **Aplicativo da Web**. Em **Agenda → Google Agenda → Configurar aplicativo Google**, copie o endereço exibido e cadastre-o entre os **URIs de redirecionamento autorizados**. Na instalação oficial, o endereço é `https://crm.wordpane.dev/api/google-calendar/callback`. O CRM calcula o endereço a partir de sua URL pública configurada.
4. Um superadministrador deve salvar o **ID do cliente OAuth** e o **segredo do cliente** nesse formulário. O CRM guarda o segredo e os tokens de atualização criptografados usando a chave derivada de `AUTH_SECRET`.
5. Cada organizador com acesso à Agenda deve clicar em **Conectar minha conta Google** e autorizar o acesso. A integração solicita identificação da conta e permissão para gerenciar eventos nos calendários que ela possui. O organizador precisa de uma conta que permita criar conferências no Meet.

Consulte as [instruções oficiais de autorização OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) e a [documentação de criação de eventos e conferências](https://developers.google.com/workspace/calendar/api/guides/create-events).

## Agendamento

Na **Agenda** ou na ficha da oportunidade, clique em **Agendar reunião** e preencha o assunto e o horário. Em **E-mails dos convidados**, digite um endereço e pressione **Enter**, ou cole vários endereços separados por vírgula, ponto e vírgula ou quebra de linha. O CRM reúne os endereços repetidos em um único convite. Na oportunidade, o e-mail do contato já vem preenchido.

Para fazer a reunião por vídeo, marque **Gerar link do Google Meet**. Marque **Convidar pelo Google Agenda** para que o Google avise os participantes. O evento inclui o assunto, o horário e os convidados. O link aparece na ficha da reunião e no convite ICS. Quando a reunião está vinculada a uma empresa, cada usuário do portal dessa empresa que foi convidado pelo seu e-mail encontra o link na própria Agenda.

Para uma reunião presencial ou com link informado manualmente, marque **Enviar convites de calendário por e-mail**. Cada participante recebe uma mensagem individual com o arquivo ICS, que inclui a pauta e as observações. O envio usa o SMTP configurado no CRM.

Em **Editar reunião**, você pode acrescentar um endereço ou usar o **×** ao lado de quem saiu. Com o envio de convites ativado, quem entra recebe o convite e quem sai recebe o cancelamento. Alterar a data atualiza o mesmo compromisso. Cancelar a reunião avisa os participantes convidados.

Se o Google ainda estiver preparando o link ou houver uma falha de comunicação, a reunião fica gravada no CRM. Abra sua ficha e use **Sincronizar Google Meet**. Se a autorização expirou, reconecte a mesma conta do organizador e repita a sincronização. Reuniões presenciais e convites ICS via SMTP continuam disponíveis.

Se o organizador foi excluído permanentemente do CRM, um superadministrador pode confirmar o encerramento na ficha. Nesse caso, a organização precisa cancelar o evento original diretamente no Google Agenda e avisar os convidados.
