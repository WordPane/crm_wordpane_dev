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
| 5. Suporte | Conversa na demanda, respostas prontas, base de conhecimento | 🟡 **PR #6 aberto, aguardando merge** |
| 6. Automações e extras | Ver seção 4 | ⏳ Não iniciada |

---

## 2. Pendências imediatas (antes de começar coisa nova)

### 2.1 Fechar a fase 5
- [ ] Revisar e fazer merge do PR #6 (`feat/suporte`), que vai para produção
  pelo autodeploy do Dokploy.
- [ ] Confirmar que a migração `0045_support` rodou no start do container. Ela
  cria as tabelas `demand_messages`, `reply_templates` e `kb_articles`.
- [ ] Em produção:
  - [ ] Abrir uma demanda e trocar mensagens entre a equipe e o cliente.
  - [ ] Conferir que a nota interna não aparece no portal.
  - [ ] Conferir as notificações e a reabertura quando o cliente responde uma
    demanda concluída.
- [ ] Escrever os primeiros artigos da base de conhecimento (admin →
  Conhecimento) e revisar as 3 respostas prontas (Configurações → Suporte).

### 2.2 Operação no Dokploy
- [ ] Agendar os crons no Dokploy. Todos são chamados com o header
  `Authorization: Bearer $CRON_SECRET`:
  - `/api/cron/lembretes-cobrancas`: diário. **O comportamento mudou na fase 4:**
    antes mandava lembrete todo dia, sem limite. Agora segue a configuração em
    Configurações → Financeiro (3 dias antes, no vencimento, e depois a cada
    3 dias, até 5 vezes).
  - `/api/cron/lembretes-vendas`: diário (follow-ups do funil).
  - `/api/cron/lembretes-tarefas`, `/api/cron/tarefas-recorrentes`,
    `/api/cron/planos-manutencao`, `/api/cron/reconciliar-pagamentos`:
    conferir se já estão agendados.
- [ ] Validar uma cobrança real pelo Asaas, incluindo a cobrança de horas da
  fase 3. Localmente só foi testado o caminho de erro (rollback), porque não
  havia Asaas configurado.

---

## 3. Débitos técnicos encontrados durante o desenvolvimento

| # | Problema | Onde | Sugestão |
|---|---|---|---|
| 1 | A classe `.chip` fica na camada `utilities`, depois das cores do Tailwind, e sobrescreve cores customizadas. Exemplo: as etiquetas "Cliente" e "Demanda do cliente" saem verdes em vez de âmbar. Nos chips novos o problema foi contornado com o modificador `!`. | `src/app/globals.css` (`.chip`) | Mover `.chip` para `@layer components` (ou para um `@utility` com prioridade menor) e tirar os `!`. |
| 2 | O placeholder dos editores tiptap não aparece, porque falta o CSS de `.is-editor-empty::before`. | editores em `src/components/comments/rich-editor.tsx`, `src/components/kb/kb-article-form.tsx` | Adicionar o CSS padrão do placeholder do tiptap no `globals.css`. |
| 3 | O editor de comentários limpa o texto ao enviar, antes de saber se deu certo. Se a action falhar, o texto se perde. | `rich-editor.tsx` (`submit`) | Só limpar depois do sucesso (devolver uma Promise no `onSubmit`). |
| 4 | A equipe não consegue ver o portal como o cliente vê, porque o layout do portal redireciona quem não é cliente. | `src/app/(portal)/portal/layout.tsx` | Criar um modo "visualizar como cliente" só leitura para super admin, ou uma pré-visualização dos artigos no admin. |
| 5 | Em dev aparece o erro do service worker do PWA ("1 issue"). É inofensivo, mas polui o console. | registro do SW | Não registrar o SW em `NODE_ENV=development`. |
| 6 | A contagem de visualizações dos artigos soma +1 a cada acesso, sem deduplicar. | `incrementKbViews` em `src/lib/queries/support.ts` | Deduplicar por usuário e por dia, se o número for usado para decidir algo. |
| 7 | O voto "ajudou?" não impede votos repetidos. | `voteKbArticle` em `src/server/actions/support.ts` | Criar uma tabela de votos por usuário, se precisar de precisão. |

---

## 4. Fase 6: automações e extras (planejada)

A ordem sugerida vai do maior impacto para o menor.

### 4.1 Automações de demandas e suporte
- [ ] **SLA de demandas:** prazo de primeira resposta e de solução por prioridade.
  Mostrar alerta na lista quando estourar e notificar o responsável.
- [ ] **Responsável pela demanda:** campo `assigneeId` em `demands`, com filtro
  "minhas demandas".
- [ ] **Fechamento automático:** demanda "concluída" sem resposta do cliente por
  X dias vira encerrada, com aviso antes.
- [ ] **Pesquisa de satisfação** (CSAT 1–5) quando a demanda é concluída,
  respondida no portal.
- [ ] **Sugestão de artigos:** ao abrir uma demanda nova no portal, sugerir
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
- [ ] **Orçamento aprovado → projeto automático** a partir de um modelo de
  projeto (`project_templates` já existe).
- [ ] **Contrato e assinatura** do orçamento aprovado (aceite com nome, IP e
  data no portal).
- [ ] **Metas de vendas** por usuário/mês, com progresso no dashboard.

### 4.4 Financeiro
- [ ] **Cobrança recorrente** para planos de manutenção, integrada ao Asaas
  (assinaturas).
- [ ] **Despesas recorrentes** (aluguel, ferramentas) geradas pelo cron.
- [ ] **Exportação** de relatórios financeiros em CSV/PDF.
- [ ] **DRE simplificada** (receitas por categoria menos despesas por categoria).

### 4.5 Extras e qualidade de vida
- [ ] **Relatórios de horas** por pessoa, projeto e cliente (os dados já estão
  em `time_entries`).
- [ ] **Calendário unificado** (tarefas, reuniões, vencimentos de cobrança) na
  Agenda.
- [ ] **Permissões finas** por papel (ex.: equipe sem acesso ao financeiro),
  além de `super_admin` e equipe.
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
