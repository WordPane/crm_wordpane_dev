# Próximos passos do CRM WordPane

Documento de continuidade, escrito em 01/12/2026. Resume o que já foi entregue,
o que falta para fechar o que está em andamento e o que foi planejado para as
próximas etapas.

Objetivo geral: deixar o CRM no nível do Perfex CRM, em 6 fases.

---

## 1. Situação atual

| Fase | Escopo | Status |
|---|---|---|
| 1. Visual | Layout, sidebar agrupada, chips, tema claro/escuro | ✅ Em produção (PR #2) |
| 2. Contatos e vendas | Contatos, funil de vendas, etiquetas, captura de leads | ✅ Em produção (PR #3) |
| 3. Entregas | Quadro e calendário de tarefas, subtarefas, registro de horas, cobrança de horas | ✅ Em produção (PR #4) |
| 4. Financeiro | Despesas, relatórios financeiros, lembretes de cobrança configuráveis | ✅ Em produção (PR #5) |
| 5. Suporte | Conversa na demanda, respostas prontas, base de conhecimento | ✅ PR #6 integrado à main e migração 0045 confirmada em produção |
| 6. Automações e extras | Ver seção 4 | Em andamento. Verificações e entregas detalhadas abaixo. |

---

## 2. Continuidade da revisão de 01/12/2026

| Área | Verificação e resultado |
|---|---|
| Publicação anterior | O PR #6 foi integrado em `cd432c7`. O container aplicou a 0045. Confirmamos as tabelas da conversa, dos artigos e das três respostas prontas no PostgreSQL de produção. |
| Atendimento | No PostgreSQL de teste, a conversa entre equipe e cliente preservou as notas internas. Uma resposta do cliente reabriu a demanda e a conversão concorrente criou uma única tarefa, preservando conversa e anexos. A 0046 acrescenta três artigos, responsável, SLA e satisfação. |
| Vendas e entregas | Testados captura e deduplicação do lead, conversão em cliente e contato, aprovação do orçamento e criação de projeto a partir do modelo. A busca global respeita também a participação no projeto. A recorrência aceita séries sem fim e impede duplicação por execuções concorrentes. |
| Financeiro | Com Asaas simulado foram exercitados faturamento de horas, renovação de plano, recusas, timeout e processamento de webhook. Em produção, uma consulta de leitura ao Asaas confirmou o identificador, valor, vencimento e status de uma cobrança recebida. A emissão de horas foi validada no simulador por escolha do responsável. |
| Arquivos e mensagens | O MinIO de produção foi restabelecido com o volume original. Os 107 objetos registrados responderam com o tamanho esperado. Um objeto temporário passou por gravação, leitura e remoção. A conexão SMTP autenticou; as consultas de CEP e CNPJ retornaram dados no CRM. |
| Interface e perfis | Revisados os painéis e a navegação da equipe e do cliente em desktop e celular, nos temas claro e escuro. Os testes de conta cobriram sessão revogada, impersonação, proteção do último super administrador e uso concorrente de links de recuperação. |
| Agendamento | No host do Dokploy as rotinas existentes usam `/etc/cron.d/crm-wordpane-crons`. As seis rotinas documentadas estão cadastradas uma vez cada. A nova versão também requer `/api/cron/demandas` no minuto 5 de cada hora. O segredo fica no servidor. |

No build standalone, 54 rotas autenticadas da equipe e do portal foram abertas com dados fictícios. Também passaram o formulário de lead público, o orçamento público com PDF, o acesso por credenciais e os sete crons com a autenticação esperada. No navegador, a equipe viu a imagem da nota interna e o cliente recebeu 404 para a mesma imagem.

O SLA usa horas corridas. Os pares de prazos para primeira resposta e solução são 1/8 na urgência, 4/24 na prioridade alta, 8/48 na média e 24/120 na baixa. O encerramento automático começa desativado. O administrador pode escolher o intervalo em Configurações → Suporte. O cliente recebe um aviso com pelo menos 24 horas de antecedência.

### Agenda e administração da equipe

- O aplicativo Google é configurado uma vez por um super administrador. Cada organizador conecta a própria conta na Agenda. O convite ao cliente é opcional. Consulte o [guia de configuração do Meet](GOOGLE_MEET.md).
- A administração da equipe permite selecionar os módulos e liberar clientes específicos ou todos os clientes com exceções. Para aplicar a nova carteira a uma conta antiga, edite o membro em **Equipe**.
- A homologação com uma conta real do Google depende da configuração OAuth da organização. Depois da conexão, valide a criação, o reagendamento e o cancelamento com uma caixa de e-mail de teste.

### Próximas ações e retornos comerciais

- Ao marcar uma reunião como realizada, registre o resumo e as próximas ações. Cada ação tem prazo e um ou mais responsáveis com acesso à reunião. A equipe também pode acrescentar uma ação na ficha de uma reunião já realizada. A conclusão por um dos responsáveis retira a pendência da fila de todos.
- Um orçamento enviado aparece na agenda do responsável com retorno em dois dias úteis, contando de segunda a sexta no horário de São Paulo. Uma validade próxima antecipa esse primeiro retorno para a véspera do vencimento, a partir do dia do envio. Na ficha do orçamento, registre a conversa e combine a próxima data. A aprovação ou recusa encerra o acompanhamento e preserva o histórico.
- A seção **Precisa da minha ação** na Visão geral reúne as pendências pessoais vencidas ou previstas para hoje. A Agenda também permite consultar as datas futuras. Os indicadores contam as reuniões comerciais realizadas pelo responsável sem ação cadastrada e os orçamentos dele com retorno atrasado.

### Tarefas compartilhadas

- Em **Responsáveis**, selecione os membros que trabalham na tarefa. Todos compartilham o status, o prazo, o checklist e a conversa. As horas ficam vinculadas a quem fez cada lançamento.
- Em **Tarefas → Filtrar por responsável → Minhas tarefas**, a lista, o quadro e o calendário mostram as atribuições pessoais. **Mostrar concluídas** inclui o histórico. Na **Agenda**, selecione **Minhas tarefas** no filtro de tipo para conferir seus prazos em aberto.
- Uma série recorrente guarda a própria seleção de responsáveis. Alterar a série afeta as próximas ocorrências. Editar uma ocorrência afeta apenas aquela tarefa.

### Acompanhamento operacional

- Em **Projetos → Etapas**, use **Solicitar retorno do cliente** para informar o que precisa ser enviado ou aprovado, escolher um usuário do portal e indicar o prazo. O destinatário responde na etapa pelo portal. A resposta muda a etapa para **Em revisão**. O painel do responsável destaca respostas para revisar e prazos vencidos.
- Em **Financeiro → Horas a faturar**, revise as horas finalizadas e faturáveis de cada projeto, a tarifa e o valor estimado. Selecione os lançamentos desejados e confirme a emissão pelo Asaas. Às sextas-feiras, as pessoas do financeiro com pendências na carteira recebem um aviso conforme suas preferências de notificação.
- Em **Clientes → Manutenção**, confira o saldo de cada plano. Quando sobra um crédito ou o saldo se esgota em uma categoria coberta, a pendência aparece no painel do responsável. O aviso interno é registrado uma vez por plano, categoria e ciclo. Quando o saldo é recomposto, a pendência sai do painel.

### Clientes, Projetos, Vendas e relatórios

- Use o seletor de colunas em **Clientes** e **Projetos** para ajustar a lista. As fichas mostram um resumo e mantêm os dados operacionais nas abas correspondentes.
- Em **Vendas**, alterne entre **Projetos sob medida** e **Manutenção**. As oportunidades e etapas existentes seguem no funil padrão. Um superadministrador pode criar funis e personalizar as etapas em **Configurações → Vendas**.
- Em **Financeiro → Relatório de horas**, filtre por período e cliente. O relatório usa a data de início dos lançamentos finalizados e separa horas trabalhadas, faturáveis, a faturar, faturadas e de cortesia. O módulo Financeiro e a carteira do usuário determinam os resultados.
- Em **Configurações → Automações**, um superadministrador pode alterar o prazo inicial de retorno, o dia do aviso de horas e o saldo que dispara avisos de manutenção. Consulte o histórico das rotinas para ver volumes processados, destinatários e falhas.

### Painéis da equipe e do cliente

A **Visão geral** da equipe reúne negociações abertas, demandas, tarefas vencidas e contas a receber. A fila de atendimento prioriza o prazo de primeira resposta. A fila de entregas começa pelas tarefas de prazo mais antigo. A agenda mostra as reuniões e os retornos do responsável. O histórico financeiro cobre os últimos seis meses. Comentários, anexos e registros de atividade são consultados no módulo correspondente.

Os indicadores de demandas e cobranças abrem listas filtradas com os mesmos critérios usados no cálculo. Uma cobrança aberta entra em vencidas quando o dia do vencimento passou no horário de Brasília. A que vence hoje permanece em **A vencer**. Cada perfil visualiza apenas as empresas e os projetos aos quais tem acesso.

O início do portal destaca cobranças vencidas, orçamentos aguardando aprovação, projetos em andamento e próximas entregas. As assinaturas ficam no Financeiro. As telas da equipe e do portal compartilham tipografia de títulos, cabeçalhos de lista, tratamento de estados vazios e estilos de tabela.

### Verificações operacionais ainda distintas dos testes isolados

- A conversa, a reabertura, a satisfação e o isolamento de notas foram exercitados com usuários fictícios e a aplicação do CRM. Uma troca acompanhada com um cliente real continua disponível como homologação da equipe.
- O teste SMTP verificou autenticação e conexão. A confirmação de entrega na caixa de um destinatário e a resposta por e-mail são etapas distintas.
- Uma cobrança nova com valor real e a criação de hospedagem de cliente não fazem parte das transações de teste desta revisão.

## 3. Débitos técnicos do painel anterior

| Item | Resultado da revisão |
|---|---|
| Cores dos chips | Estilos base na camada de componentes, com cores por tipo e tema. |
| Placeholder e envio de comentários | Placeholder visível. O editor mantém o texto até o servidor confirmar o envio. |
| Prévia dos artigos | A equipe pode abrir a prévia no administrativo. |
| Service worker em desenvolvimento | Registro condicionado ao ambiente de produção. |
| Métricas dos artigos | Leitura deduplicada por usuário e dia, avaliação vinculada ao usuário. |
| Imagens do editor | A 0047 vincula novas imagens privadas ao comentário, mensagem ou artigo. A leitura segue a permissão do registro. |

---

## 4. Fase 6 em andamento

A ordem sugerida vai do maior impacto para o menor.

### 4.1 Automações de demandas e suporte
- [x] **SLA de demandas:** prazo de primeira resposta e de solução por prioridade.
  Mostrar alerta na lista quando estourar e notificar o responsável.
- [x] **Responsável pela demanda:** campo `assigneeId` em `demands`, com filtro
  "minhas demandas".
- [x] **Fechamento automático:** demanda "concluída" sem resposta do cliente por
  X dias vira encerrada, com aviso antes.
- [x] **Pesquisa de satisfação** (CSAT 1–5) quando a demanda é concluída,
  respondida no portal.
- [x] **Sugestão de artigos:** ao abrir uma demanda nova no portal, sugerir
  artigos da base de conhecimento pelo título (busca `ilike` já existe em
  `listKbArticles`).
- [ ] **Resposta por e-mail:** cliente responde o e-mail de notificação e a
  mensagem entra na conversa (precisa de caixa de entrada e webhook, maior
  esforço).

### 4.2 Regras de automação (motor simples)
- [ ] Tela "Automações" em Configurações, no modelo **gatilho → condição →
  ação**:
  - Gatilhos: demanda criada, status mudou, tarefa atrasada, cobrança vencida,
    negócio parado X dias, orçamento aprovado.
  - Ações: notificar usuário, mudar status, criar tarefa, enviar e-mail ao
    cliente, aplicar etiqueta.
- [ ] Guardar as regras em `app_settings` ou em tabela própria, e executar nos
  pontos onde os eventos já são registrados (`logActivity` e as server actions).
- [ ] Log de execução das automações (para auditoria e depuração).

### 4.3 Vendas
- [x] **Orçamento aprovado → projeto automático** a partir de um modelo de
  projeto (`project_templates` já existe).
- [ ] **Contrato e assinatura** do orçamento aprovado (aceite com nome, IP e
  data no portal).
- [ ] **Metas de vendas** por usuário/mês, com progresso no dashboard.

- [x] **Múltiplos funis:** o quadro, os indicadores e a previsão acompanham o funil selecionado. A captação direciona o lead para a etapa configurada e verifica duplicidade dentro do funil de destino.

### 4.4 Financeiro
- [x] **Cobrança recorrente** para planos de manutenção, integrada ao Asaas
  (assinaturas).
- [ ] **Despesas recorrentes** (aluguel, ferramentas) geradas pelo cron.
- [x] **Exportação** de relatórios financeiros em CSV/PDF.
- [ ] **DRE simplificada** (receitas por categoria menos despesas por categoria).

### 4.5 Extras e qualidade de vida
- [x] **Relatório de horas** por projeto e cliente, com filtros de período.
- [x] **Calendário unificado** (tarefas, reuniões, vencimentos de cobrança) na
  Agenda.
- [x] **Permissões da equipe** por membro, com seleção de módulos e carteira de clientes com exceções.
- [ ] **Auditoria:** tela de atividades globais com filtro (a tabela
  `activities` já existe).
- [ ] **Importação** de clientes/contatos por CSV.
- [ ] **Webhooks/API** para integrar com outros sistemas.

---

## 5. Referência técnica (para quem continuar)

- **Stack:**
  - Next.js 16 (App Router; `params` e `searchParams` são Promises; ler
    `node_modules/next/dist/docs/` antes de usar APIs novas);
  - React 19;
  - Drizzle + Postgres;
  - Tailwind v4;
  - shadcn sobre Base UI (`Button render={<Link/>}`, `SelectValue` com função);
  - tiptap v3 (não re-renderiza a cada transação: usar `useEditorState` ou
    `shouldRerenderOnTransaction`);
  - sonner e lucide.
- **Migrações:**
  - gerar com `DATABASE_URL=postgres://x npx drizzle-kit generate --name <nome>`;
  - SQL extra (seeds) pode ser acrescentado no arquivo gerado;
  - em produção rodam no start do container (`build/migrate.cjs`).
- **Padrões de código:**
  - Server actions retornam `ActionResult = { success: true, id? } | { error }`
    via `actionError`.
  - Permissões: `requireUser`, `requireTeam`, `requireSuperAdmin`,
    `requireTeamCompanyAccess`, `assertProjectAccess`. Cliente do portal:
    `user.role === "client"` e `user.companyId`.
  - Notificações: `notifyUsers(ids, { type, title, body, href, bodyIsHtml? })`,
    com `teamUsersOfCompany` e `clientUsersOfCompany`.
  - Configurações: tabela chave/jsonb `app_settings` (ex.:
    `src/lib/finance/reminder-settings.ts`).
  - HTML de usuário: `sanitizeCommentHtml` (comentários e mensagens) e
    `sanitizeArticleHtml` (artigos), em `src/lib/rich-text.ts`.
- **Validação antes de abrir PR:**
  `npx tsc --noEmit && npx eslint . --quiet && npm run build:migrate && npx next build`.
- **Deploy:** push/merge na `main` faz o autodeploy no Dokploy (crm.wordpane.dev).
  Detalhes em `docs/MIGRACAO_DOKPLOY.md`.
