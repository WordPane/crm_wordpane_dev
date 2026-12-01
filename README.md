# CRM WordPane

CRM B2B completo da WordPane para gestão de clientes, projetos e demandas, com
duas áreas distintas na mesma aplicação:

- **Admin** (`/admin/*`) — backoffice da equipe interna: clientes, projetos,
  etapas, tarefas, demandas (triagem), equipe, configurações, dashboard com
  dados reais, pesquisa global (Cmd+K) e notificações.
- **Portal do cliente** (`/portal/*`) — acompanhamento de projetos e tarefas
  visíveis, abertura de demandas, upload/download de arquivos, comentários,
  notificações e perfil.

## Stack

- **Next.js 16** (App Router) + **React 19** + TypeScript estrito
- **Tailwind CSS v4** + **shadcn/ui sobre Base UI** (tema dark WordPane)
- **Drizzle ORM** + **Neon Postgres**
- **Auth.js v5** (credentials, sessão JWT) — RBAC por escopo de empresas
- **Zod** (validações), **date-fns** (datas pt-BR), **sonner** (toasts),
  **lucide-react** (ícones), **cmdk** (paleta de pesquisa)
- Storage de arquivos: disco local em dev, **Vercel Blob** em produção

### Perfis e carteiras de clientes

| Perfil | Acesso |
| --- | --- |
| Super administrador | Todos os clientes e módulos, administração da equipe e configurações globais. |
| Membro da equipe | Módulos e carteira definidos em **Equipe → Editar membro**. |
| Cliente | Portal da própria empresa, com a visibilidade definida em cada recurso. |

Ao cadastrar ou editar um membro, o super administrador pode escolher clientes específicos ou liberar todos os clientes atuais e futuros. Nesta segunda opção, marque as empresas que devem ficar de fora. Os membros anteriores à migração mantêm o acesso por atribuição e participação em projetos até que o administrador escolha outra regra.

A seleção de módulos é independente da carteira. Por exemplo, uma pessoa pode trabalhar nas tarefas dos clientes atribuídos e ter o cadastro de clientes desabilitado. Excluir um membro encerra seu acesso, libera o e-mail e preserva sua autoria no histórico de trabalho.

A configuração do aplicativo Google e a conexão de cada organizador estão descritas no [guia de reuniões com Meet](docs/GOOGLE_MEET.md).

## Setup

A instalação requer Node.js 22.12 ou superior e PostgreSQL.

```bash
# 1. Dependências
npm install

# 2. Variáveis de ambiente
cp .env.example .env.local
#    - DATABASE_URL: connection string do Neon
#    - AUTH_SECRET: gere com `npx auth secret` (ou `openssl rand -base64 32`)
#      NÃO regenere depois: invalida os segredos gravados (SMTP/Asaas)
#    - BLOB_READ_WRITE_TOKEN: opcional em dev (ver seção Storage)

# 3. Banco de dados
npm run db:migrate          # aplica as migrações (drizzle/)
npm run db:seed:minimal     # status de projeto/tarefa (obrigatórios)

# 4. Rodar
npm run dev          # http://localhost:3000
```

### Primeiro acesso

Com o banco limpo, a aplicação abre o **wizard `/setup`**: o passo 1 cria a
conta do super admin e o passo 2 guia a configuração da marca, do emissor, do
SMTP e do Asaas (tudo ajustável depois em `/admin/configuracoes`).

Para popular com **dados de demonstração** em ambiente de desenvolvimento,
rode `npm run db:seed` (empresa XPTO, projeto, demanda e usuários fictícios).

## White-label e revenda (nova instância por cliente)

O sistema é personalizável por instância, sem rebuild: nome, logo, favicon e
cores (primária e fundo) ficam em `app_settings["brand.config"]` e são
aplicados em runtime no admin, portal, login, orçamento público, e-mails e
PDF do orçamento. A configuração é feita em **Admin → Configurações → Marca**
(super admin) ou durante a instalação.

Para instalar uma nova instância:

```bash
npm run setup   # pergunta DATABASE_URL/Blob/timezone, gera AUTH_SECRET e
                # CRON_SECRET únicos, roda migrations + seed mínimo
```

Depois do deploy (na Vercel, cadastre as mesmas variáveis de ambiente), abra
`https://SEU-DOMINIO/setup` para criar o super admin e personalizar a marca.
Checklist pós-deploy: webhook do Asaas apontado para
`https://SEU-DOMINIO/api/webhooks/asaas` (token em Configurações) e env
`CRON_SECRET` cadastrada (cron de lembretes em `vercel.json`).

## Scripts

| Comando             | Descrição                                  |
| ------------------- | ------------------------------------------ |
| `npm run dev`       | Servidor de desenvolvimento                |
| `npm run build`     | Build de produção (typecheck + lint)       |
| `npm run start`     | Sobe o build de produção                   |
| `npm run lint`      | ESLint                                     |
| `npm run db:generate` | Gera migração a partir do schema Drizzle |
| `npm run db:migrate`  | Aplica migrações pendentes               |
| `npm run db:seed`     | Popula o banco com dados demo            |
| `npm run db:seed:minimal` | Apenas os dados obrigatórios (status) |
| `npm run setup`       | Instalador de nova instância (white-label) |
| `npm run db:studio`   | Drizzle Studio (inspeção do banco)       |

## Estrutura

```
src/
├── app/
│   ├── (auth)/login/        # Login único (redireciona por papel)
│   ├── (admin)/admin/       # Backoffice: dashboard, clientes, projetos,
│   │                        #   demandas, tarefas, equipe, configurações,
│   │                        #   notificações
│   ├── (portal)/portal/     # Portal do cliente: projetos, demandas,
│   │                        #   arquivos, notificações, perfil
│   └── api/                 # auth, upload, files (download), avatar,
│                            #   search (Cmd+K), notifications/unread-count
├── components/
│   ├── ui/                  # shadcn/ui sobre Base UI
│   ├── layout/              # sidebar, navbar, sino, paleta de pesquisa
│   └── <domínio>/           # companies, projects, tasks, demands,
│                            #   comments, attachments, activities…
├── lib/
│   ├── access/permissions.ts  # requireUser/requireTeam/visibleCompanyIds
│   ├── auth/                  # Auth.js v5 (credentials + JWT)
│   ├── db/                    # schema Drizzle, conexão Neon, seed
│   ├── queries/               # leituras (sempre escopadas por papel)
│   ├── storage/               # driver local (.storage) + Vercel Blob
│   ├── validations/           # schemas Zod
│   ├── activities.ts          # timeline/histórico (logActivity)
│   └── notifications.ts       # notifyUsers + destinatários por empresa
├── server/actions/            # server actions (mutações, "use server")
└── proxy.ts                   # middleware do Next 16 (guarda de rotas)
```

## Decisões de arquitetura

- **Demanda vira tarefa via triagem manual.** O cliente abre a demanda no
  portal; a equipe muda o status e, quando fizer sentido, converte em tarefa de
  um projeto (origem `demanda_cliente`). Nada é automático.
- **Storage**: em dev os arquivos vão para `./.storage` (sem dependências
  externas); em produção, com `BLOB_READ_WRITE_TOKEN` definido, o upload vai
  direto do navegador para o Vercel Blob (`upload()` de `@vercel/blob/client`
  + `handleUpload` em `/api/upload`), sem passar pelo corpo da função
  serverless (limite de ~4,5 MB na Vercel). O cliente descobre o driver ativo
  via `GET /api/upload` e o helper `uploadFile` (`src/lib/upload.ts`) escolhe
  o fluxo. Metadados ficam na tabela `attachments`; download autenticado via
  `/api/files/[id]`.
- **Middleware = `src/proxy.ts`.** No Next 16 o arquivo de middleware passa a
  se chamar `proxy.ts` — é ele quem protege `/admin/*` e `/portal/*` e
  redireciona cada papel para a sua home.
- **Escopo em toda leitura.** Toda query do admin passa por
  `visibleCompanyIds`; toda query do portal filtra pela empresa do usuário e
  por `visibleToClient` nas tarefas.
- **Notificações internas** (tabela `notifications`): comentários, uploads,
  novas demandas, mudanças de status e atribuição de tarefa disparam registros
  para a equipe ou para os clientes da empresa (nunca para o próprio autor). O
  sino faz polling do contador a cada 60s. Cada notificação também dispara
  e-mail transacional (best-effort, template único white-label em
  `src/lib/email/`) quando o SMTP está configurado — mesmo e-mail usado nas
  boas-vindas de novos usuários e na recuperação de senha
  (`/recuperar-senha` → token em `password_reset_tokens`, válido por 1h).
- **Pesquisa global** (`Cmd+K` no admin): route `/api/search` com ILIKE
  escopado e limite de 5 por grupo; paleta com `cmdk` + debounce de 300ms.

## Roadmap

### Fase 2

- Relatórios e exportação (horas por projeto, SLA de demandas)
- Comentários com menções (@usuário) e anexos inline
- Templates de projeto (etapas/tarefas pré-definidas)
- Preferências de notificação por usuário (in-app + e-mail)
- Audit log administrativo (quem alterou o quê, quando)

### Fase 3

- App mobile (companion do portal do cliente)
- Integrações externas (webhooks, API pública com tokens)
- Faturamento/contratos vinculados aos projetos
- Multi-instância gerenciada (painel central das instâncias white-label)
