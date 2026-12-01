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

Na **Agenda** ou na ficha da oportunidade, clique em **Agendar reunião**, preencha o assunto e o horário e marque **Gerar link do Google Meet**. Para enviar o convite ao cliente, informe o e-mail e marque **Incluir o cliente no convite do Google Agenda**. A pauta e as observações ficam na ficha da equipe e no arquivo ICS exportado. O evento enviado ao Google inclui assunto, horário e convidados.

O link aparece na ficha da reunião e no arquivo de convite ICS. Quando a reunião é vinculada a uma empresa, o usuário do portal com o e-mail convidado também a encontra em sua Agenda. O CRM atualiza o mesmo evento no reagendamento e envia as alterações de convidados pelo Google. Cancelar uma reunião agendada também cancela o evento.

Se o Google ainda estiver preparando o link ou houver uma falha de comunicação, a reunião fica gravada no CRM. Abra sua ficha e use **Sincronizar Google Meet**. Se a autorização expirou, reconecte a mesma conta do organizador e repita a sincronização. Reuniões presenciais e convites ICS via SMTP continuam disponíveis.

Se o organizador foi excluído permanentemente do CRM, um superadministrador pode confirmar o encerramento na ficha. Nesse caso, a organização precisa cancelar o evento original diretamente no Google Agenda e avisar os convidados.
