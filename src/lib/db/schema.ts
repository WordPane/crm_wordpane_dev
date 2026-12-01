import { relations, sql } from "drizzle-orm";
import {
  boolean,
  customType,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

import { DEFAULT_PIPELINE_ID } from "@/lib/deals/pipelines";

// ─────────────────────────── Enums ───────────────────────────

export const userRoleEnum = pgEnum("user_role", [
  "super_admin",
  "admin",
  "client",
]);
export const companyAccessModes = ["legacy", "selected", "all"] as const;
export type CompanyAccessMode = (typeof companyAccessModes)[number];
export const companyAccessModeEnum = pgEnum("company_access_mode", companyAccessModes);

export const userStatusEnum = pgEnum("user_status", [
  "active",
  "invited",
  "suspended",
]);
export const companyStatusEnum = pgEnum("company_status", [
  "ativo",
  "inativo",
  "prospect",
]);
export const projectTypeEnum = pgEnum("project_type", [
  "site_institucional",
  "landing_page",
  "sistema_web",
  "saas",
  "integracao",
  "api",
  "outro",
]);
export const priorityEnum = pgEnum("priority", [
  "baixa",
  "media",
  "alta",
  "urgente",
]);
export const milestoneStatusEnum = pgEnum("milestone_status", [
  "aguardando_cliente",
  "em_revisao",
  "pendente",
  "em_andamento",
  "concluida",
]);
export const taskOriginEnum = pgEnum("task_origin", [
  "interna",
  "demanda_cliente",
]);
export const demandStatusEnum = pgEnum("demand_status", [
  "aberta",
  "em_analise",
  "em_andamento",
  "concluida",
  "recusada",
  "encerrada",
]);
export const demandCategoryEnum = pgEnum("demand_category", [
  "suporte",
  "alteracao",
  "nova_funcionalidade",
  "correcao",
  "nova_pagina",
  "outro",
]);
export const registrationStatusEnum = pgEnum("registration_status", [
  "pendente",
  "aprovado",
  "recusado",
]);
export const quoteStatusEnum = pgEnum("quote_status", [
  "draft",
  "sent",
  "approved",
  "rejected",
  "requested",
]);
export const quoteDiscountTypeEnum = pgEnum("quote_discount_type", [
  "amount",
  "percent",
]);
export const serviceBillingEnum = pgEnum("service_billing", [
  "one_time",
  "recurring",
]);
export const subscriptionCycleEnum = pgEnum("subscription_cycle", [
  "weekly",
  "monthly",
  "quarterly",
  "semiannually",
  "yearly",
]);
export const chargeBillingTypeEnum = pgEnum("charge_billing_type", [
  "pix",
  "boleto",
  "credit_card",
  "undefined",
]);
export const chargeStatusEnum = pgEnum("charge_status", [
  "pending",
  "confirmed",
  "received",
  "overdue",
  "refunded",
  "cancelled",
]);
export const invoiceStatusEnum = pgEnum("invoice_status", [
  "scheduled",
  "synchronized",
  "authorized",
  "error",
  "canceled",
]);
export const invoiceEmissionEnum = pgEnum("invoice_emission", [
  "apos_pagamento",
  "junto_cobranca",
  "nao_emitir",
]);
export const personTypeEnum = pgEnum("person_type", ["pj", "pf"]);
export const meetingStatusEnum = pgEnum("meeting_status", [
  "agendada",
  "realizada",
  "cancelada",
]);
export const dealSourceEnum = pgEnum("deal_source", [
  "site",
  "indicacao",
  "whatsapp",
  "instagram",
  "google",
  "linkedin",
  "prospeccao",
  "evento",
  "cliente_atual",
  "outro",
]);

// ─────────────────────────── Empresas (clientes) ───────────────────────────

export const companies = pgTable(
  "companies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    razaoSocial: varchar("razao_social", { length: 255 }).notNull(),
    nomeFantasia: varchar("nome_fantasia", { length: 255 }),
    personType: personTypeEnum("person_type").notNull().default("pj"), // pj = CNPJ, pf = CPF
    cnpj: varchar("cnpj", { length: 18 }), // CNPJ ou CPF, conforme personType
    inscricaoEstadual: varchar("inscricao_estadual", { length: 30 }),
    logradouro: varchar("logradouro", { length: 255 }),
    numero: varchar("numero", { length: 20 }),
    complemento: varchar("complemento", { length: 120 }),
    bairro: varchar("bairro", { length: 120 }),
    cidade: varchar("cidade", { length: 120 }),
    estado: varchar("estado", { length: 2 }),
    cep: varchar("cep", { length: 9 }),
    pais: varchar("pais", { length: 60 }).notNull().default("Brasil"),
    telefone: varchar("telefone", { length: 20 }),
    whatsapp: varchar("whatsapp", { length: 20 }),
    site: varchar("site", { length: 255 }),
    email: varchar("email", { length: 255 }),
    status: companyStatusEnum("status").notNull().default("ativo"),
    observacoes: text("observacoes"),
    asaasCustomerId: varchar("asaas_customer_id", { length: 40 }), // cliente no Asaas (criado sob demanda)
    // Emissão automática da NFS-e: não emitir (padrão), junto da cobrança
    // ou após o pagamento (definido pela equipe)
    invoiceEmission: invoiceEmissionEnum("invoice_emission")
      .notNull()
      .default("nao_emitir"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("companies_cnpj_key").on(t.cnpj)],
);

export type NotificationChannel = "in_app" | "email" | "digest";

export type NotificationSettings = {
  /** Canais ativos por categoria. Quando omitido, usa o padrão. */
  channels?: Partial<
    Record<NotificationCategory, NotificationChannel[]>
  >;
  /** Receber e-mail digest diário em vez de imediato. */
  digest?: boolean;
};

/** Categorias de eventos que geram notificação. */
export type NotificationCategory =
  | "task"
  | "comment"
  | "project"
  | "demand"
  | "quote"
  | "charge"
  | "system";

// ─────────────────────────── Usuários ───────────────────────────

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    phone: varchar("phone", { length: 20 }),
    position: varchar("position", { length: 120 }), // cargo
    avatarUrl: text("avatar_url"),
    role: userRoleEnum("role").notNull().default("client"),
    status: userStatusEnum("status").notNull().default("active"),
    companyAccessMode: companyAccessModeEnum("company_access_mode").notNull().default("legacy"),
    allowedModules: text("allowed_modules").array(),
    sessionVersion: integer("session_version").notNull().default(0),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    // Só tem significado para role "client": gerencia os usuários da própria empresa
    isCompanyAdmin: boolean("is_company_admin").notNull().default(false),
    // Preferência: receber popup na tela quando chega notificação nova
    notifyPopup: boolean("notify_popup").notNull().default(false),
    /** Preferências de notificação por tipo de evento (in_app, email, digest). */
    notificationSettings: jsonb("notification_settings").$type<NotificationSettings>(),
    // Preenchido apenas para usuários clientes (portal)
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "cascade",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_key").on(t.email),
    index("users_company_idx").on(t.companyId),
  ],
);

// Empresas atribuídas nos modos de carteira selecionada e legado.
export const adminCompanyAssignments = pgTable(
  "admin_company_assignments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    adminId: uuid("admin_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("admin_company_unique").on(t.adminId, t.companyId),
    index("admin_company_company_idx").on(t.companyId),
  ],
);

export const adminCompanyExclusions = pgTable(
  "admin_company_exclusions",
  {
    adminId: uuid("admin_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.adminId, t.companyId] })],
);

// ─────────────────────────── Status configuráveis ───────────────────────────

export const projectStatuses = pgTable("project_statuses", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 80 }).notNull().unique(),
  color: varchar("color", { length: 20 }).notNull().default("#00d164"),
  position: integer("position").notNull().default(0),
  isFinal: boolean("is_final").notNull().default(false),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const taskStatuses = pgTable("task_statuses", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 80 }).notNull().unique(),
  color: varchar("color", { length: 20 }).notNull().default("#00d164"),
  position: integer("position").notNull().default(0),
  isFinal: boolean("is_final").notNull().default(false),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─────────────────────────── Projetos ───────────────────────────

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 200 }).notNull(),
    description: text("description"),
    type: projectTypeEnum("type").notNull().default("outro"),
    statusId: uuid("status_id").references(() => projectStatuses.id),
    ownerId: uuid("owner_id").references(() => users.id), // responsável
    startDate: date("start_date"),
    dueDate: date("due_date"),
    priority: priorityEnum("priority").notNull().default("media"),
    /** Valor da hora para cobrança das horas registradas (centavos). */
    hourlyRateCents: integer("hourly_rate_cents"),
    createdBy: uuid("created_by").references(() => users.id),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("projects_company_idx").on(t.companyId),
    index("projects_status_idx").on(t.statusId),
    index("projects_due_idx").on(t.dueDate),
  ],
);

export const projectMembers = pgTable(
  "project_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("project_members_unique").on(t.projectId, t.userId)],
);

// ─────────────────────────── Etapas (milestones) ───────────────────────────

export const milestones = pgTable(
  "milestones",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    description: text("description"),
    dueDate: date("due_date"),
    ownerId: uuid("owner_id").references(() => users.id),
    status: milestoneStatusEnum("status").notNull().default("pendente"),
    position: integer("position").notNull().default(0),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("milestones_project_idx").on(t.projectId)],
);

export const milestoneRequests = pgTable("milestone_requests", {
  id: uuid("id").primaryKey(),
  milestoneId: uuid("milestone_id").notNull().references(() => milestones.id, { onDelete: "cascade" }),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  recipientId: uuid("recipient_id").references(() => users.id, { onDelete: "set null" }),
  requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
  instruction: text("instruction").notNull(),
  dueDate: date("due_date").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  response: text("response"),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  remindedAt: timestamp("reminded_at", { withTimezone: true }),
}, t => [
  uniqueIndex("milestone_requests_active_idx").on(t.milestoneId).where(sql`${t.closedAt} is null`),
  index("milestone_requests_due_idx").on(t.dueDate).where(sql`${t.closedAt} is null and ${t.respondedAt} is null and ${t.remindedAt} is null`),
]);

// ─────────────────────────── Tarefas ───────────────────────────

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    milestoneId: uuid("milestone_id").references(() => milestones.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 220 }).notNull(),
    description: text("description"),
    ownerId: uuid("owner_id").references(() => users.id),
    priority: priorityEnum("priority").notNull().default("media"),
    dueDate: date("due_date"),
    statusId: uuid("status_id").references(() => taskStatuses.id),
    origin: taskOriginEnum("origin").notNull().default("interna"),
    visibleToClient: boolean("visible_to_client").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    lastReminderAt: timestamp("last_reminder_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("tasks_project_idx").on(t.projectId),
    index("tasks_milestone_idx").on(t.milestoneId),
    index("tasks_status_idx").on(t.statusId),
    index("tasks_due_idx").on(t.dueDate),
  ],
);

export const taskDependencies = pgTable(
  "task_dependencies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    dependsOnTaskId: uuid("depends_on_task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("task_dependencies_task_idx").on(t.taskId),
    uniqueIndex("task_dependencies_unique_idx").on(
      t.taskId,
      t.dependsOnTaskId,
    ),
  ],
);

export const taskDependenciesRelations = relations(
  taskDependencies,
  ({ one }) => ({
    task: one(tasks, {
      fields: [taskDependencies.taskId],
      references: [tasks.id],
    }),
    dependsOnTask: one(tasks, {
      fields: [taskDependencies.dependsOnTaskId],
      references: [tasks.id],
    }),
  }),
);

// ─────────────────────────── Tarefas recorrentes ───────────────────────────

export const taskRecurrenceRules = pgTable(
  "task_recurrence_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    milestoneId: uuid("milestone_id").references(() => milestones.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 220 }).notNull(),
    description: text("description"),
    ownerId: uuid("owner_id").references(() => users.id),
    priority: priorityEnum("priority").notNull().default("media"),
    statusId: uuid("status_id").references(() => taskStatuses.id),
    visibleToClient: boolean("visible_to_client").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id),
    /** semanal | quinzenal | mensal */
    frequency: varchar("frequency", { length: 20 }).notNull(),
    /** Data da primeira ocorrência (yyyy-MM-dd). */
    startDate: date("start_date").notNull(),
    /** Data limite da série, se houver. */
    endDate: date("end_date"),
    /** Última ocorrência já gerada (yyyy-MM-dd). */
    lastGeneratedDate: date("last_generated_date"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("task_recurrence_rules_project_idx").on(t.projectId),
    index("task_recurrence_rules_active_idx").on(t.active),
  ],
);

// O primeiro responsável permanece em owner_id para compatibilidade com tarefas existentes.
export const taskAssignees = pgTable("task_assignees", {
  taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, t => [primaryKey({ columns: [t.taskId, t.userId] }), index("task_assignees_user_idx").on(t.userId)]);

export const taskRecurrenceAssignees = pgTable("task_recurrence_assignees", {
  ruleId: uuid("rule_id").notNull().references(() => taskRecurrenceRules.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, t => [primaryKey({ columns: [t.ruleId, t.userId] })]);

export const taskReminderReceipts = pgTable("task_reminder_receipts", {
  taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  latestDate: date("latest_date").notNull(),
}, t => [primaryKey({ columns: [t.taskId, t.userId] })]);

export const taskRecurrenceRulesRelations = relations(
  taskRecurrenceRules,
  ({ one }) => ({
    project: one(projects, {
      fields: [taskRecurrenceRules.projectId],
      references: [projects.id],
    }),
    milestone: one(milestones, {
      fields: [taskRecurrenceRules.milestoneId],
      references: [milestones.id],
    }),
    owner: one(users, {
      fields: [taskRecurrenceRules.ownerId],
      references: [users.id],
    }),
    status: one(taskStatuses, {
      fields: [taskRecurrenceRules.statusId],
      references: [taskStatuses.id],
    }),
  }),
);

export const taskChecklistItems = pgTable(
  "task_checklist_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 300 }).notNull(),
    done: boolean("done").notNull().default(false),
    /** Subtarefa: responsável e prazo opcionais. */
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    dueDate: date("due_date"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("checklist_task_idx").on(t.taskId)],
);

// ─────────────────────────── Horas trabalhadas ───────────────────────────

export const weeklyBillingPreviewReceipts = pgTable("weekly_billing_preview_receipts", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reviewDate: date("review_date").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.reviewDate] })]);

export const timeEntries = pgTable(
  "time_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    /** null = cronômetro rodando. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    minutes: integer("minutes").notNull().default(0),
    note: varchar("note", { length: 500 }),
    billable: boolean("billable").notNull().default(true),
    /** Cobrança gerada a partir destas horas. */
    chargeId: uuid("charge_id").references((): AnyPgColumn => charges.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("time_entries_project_idx").on(t.projectId),
    index("time_entries_task_idx").on(t.taskId),
    index("time_entries_user_idx").on(t.userId),
    index("time_entries_charge_idx").on(t.chargeId),
    // Um cronômetro rodando por pessoa
    uniqueIndex("time_entries_running_unique")
      .on(t.userId)
      .where(sql`${t.endedAt} is null`),
  ],
);

// ─────────────────────────── Modelos de projeto (etapas + tarefas) ───────────────────────────

export const projectTemplates = pgTable("project_templates", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  description: text("description"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const projectTemplateMilestones = pgTable(
  "project_template_milestones",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    templateId: uuid("template_id")
      .notNull()
      .references(() => projectTemplates.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    description: text("description"),
    // dias após o início do projeto para o vencimento da etapa
    dueInDays: integer("due_in_days"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("ptm_template_idx").on(t.templateId)],
);

export const projectTemplateTasks = pgTable(
  "project_template_tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    milestoneId: uuid("milestone_id")
      .notNull()
      .references(() => projectTemplateMilestones.id, {
        onDelete: "cascade",
      }),
    title: varchar("title", { length: 220 }).notNull(),
    description: text("description"),
    priority: priorityEnum("priority").notNull().default("media"),
    visibleToClient: boolean("visible_to_client").notNull().default(true),
    // dias após o início do projeto para o vencimento da tarefa
    dueInDays: integer("due_in_days"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("ptt_milestone_idx").on(t.milestoneId)],
);

// ─────────────────────────── Comentários ───────────────────────────

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    taskId: uuid("task_id").references(() => tasks.id, {
      onDelete: "cascade",
    }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id),
    parentId: uuid("parent_id").references((): AnyPgColumn => comments.id, {
      onDelete: "set null",
    }), // resposta a outro comentário (thread de 1 nível)
    mentions: jsonb("mentions").$type<string[]>(), // ids de usuários mencionados com @
    taskMentions: jsonb("task_mentions").$type<string[]>(), // ids de tarefas mencionadas com #
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
  },
  (t) => [
    index("comments_task_idx").on(t.taskId),
    index("comments_project_idx").on(t.projectId),
  ],
);

// ─────────────────────────── Arquivos ───────────────────────────

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    taskId: uuid("task_id").references(() => tasks.id, {
      onDelete: "cascade",
    }),
    demandId: uuid("demand_id"),
    quoteId: uuid("quote_id").references(() => quotes.id, {
      onDelete: "cascade",
    }),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    fileKey: text("file_key").notNull(), // path local ou URL do blob
    fileSize: integer("file_size").notNull().default(0),
    mimeType: varchar("mime_type", { length: 120 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("attachments_project_idx").on(t.projectId),
    index("attachments_task_idx").on(t.taskId),
    index("attachments_quote_idx").on(t.quoteId),
  ],
);

// ─────────────────────────── Demandas (portal do cliente) ───────────────────────────

export const demands = pgTable(
  "demands",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }), // projeto ao qual a demanda se refere
    title: varchar("title", { length: 220 }).notNull(),
    description: text("description").notNull(),
    category: demandCategoryEnum("category").notNull().default("outro"),
    priority: priorityEnum("priority").notNull().default("media"),
    status: demandStatusEnum("status").notNull().default("aberta"),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    firstResponseAt: timestamp("first_response_at", { withTimezone: true }),
    resolutionStartedAt: timestamp("resolution_started_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    closeWarningAt: timestamp("close_warning_at", { withTimezone: true }),
    responseAlerted: boolean("response_alerted").notNull().default(false),
    resolutionAlerted: boolean("resolution_alerted").notNull().default(false),
    satisfaction: integer("satisfaction"),
    taskId: uuid("demands_task_id").references(() => tasks.id, { onDelete: "set null" }), // tarefa gerada para a equipe
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("demands_company_idx").on(t.companyId),
    index("demands_status_idx").on(t.status),
    index("demands_project_idx").on(t.projectId),
    index("demands_assignee_idx").on(t.assigneeId),
  ],
);

// ─────────────────────────── Planos de manutenção ───────────────────────────

/** Catálogo de planos de manutenção (cota mensal de ajustes/páginas). */
/** Conversa da demanda (cliente ⇄ equipe) e notas internas da equipe. */
export const demandMessages = pgTable(
  "demand_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    demandId: uuid("demand_id")
      .notNull()
      .references(() => demands.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id),
    body: text("body").notNull(), // HTML sanitizado
    /** Nota interna: só a equipe vê. */
    internal: boolean("internal").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("demand_messages_demand_idx").on(t.demandId, t.createdAt)],
);

/** Respostas prontas da equipe para a conversa das demandas. */
export const replyTemplates = pgTable("reply_templates", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: varchar("title", { length: 120 }).notNull(),
  body: text("body").notNull(), // HTML sanitizado; aceita {cliente}, {empresa}, {demanda}
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Base de conhecimento (artigos de ajuda publicados no portal). */
export const kbArticles = pgTable(
  "kb_articles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: varchar("title", { length: 200 }).notNull(),
    slug: varchar("slug", { length: 220 }).notNull().unique(),
    category: varchar("category", { length: 80 }).notNull().default("Geral"),
    summary: varchar("summary", { length: 300 }),
    body: text("body").notNull(), // HTML sanitizado
    published: boolean("published").notNull().default(false),
    views: integer("views").notNull().default(0),
    /** Votos "ajudou" / "não ajudou" dos clientes. */
    helpfulYes: integer("helpful_yes").notNull().default(0),
    helpfulNo: integer("helpful_no").notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("kb_articles_category_idx").on(t.category)],
);

// As imagens dos editores acompanham a permissão e o ciclo de vida do conteúdo.
const imageBytes = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const editorImages = pgTable("editor_images", {
  id: uuid("id").defaultRandom().primaryKey(),
  uploadedBy: uuid("uploaded_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  commentId: uuid("comment_id").references(() => comments.id, { onDelete: "cascade" }),
  messageId: uuid("message_id").references(() => demandMessages.id, { onDelete: "cascade" }),
  articleId: uuid("article_id").references(() => kbArticles.id, { onDelete: "cascade" }),
  contentType: varchar("content_type", { length: 32 }).notNull(),
  bytes: imageBytes("bytes").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("editor_images_article_idx").on(t.articleId)]);

export const kbReaders = pgTable(
  "kb_readers",
  {
    articleId: uuid("article_id").notNull().references(() => kbArticles.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    lastViewDay: date("last_view_day"),
    helpful: boolean("helpful"),
  },
  (t) => [primaryKey({ columns: [t.articleId, t.userId] })],
);

export const maintenancePlans = pgTable("maintenance_plans", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  description: text("description"),
  adjustmentsLimit: integer("adjustments_limit").notNull(),
  pagesLimit: integer("pages_limit").notNull(),
  valueCents: integer("value_cents").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Catálogo de pacotes extras (créditos consumíveis de ajustes/páginas). */
export const maintenancePackages = pgTable("maintenance_packages", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  adjustments: integer("adjustments").notNull(),
  pages: integer("pages").notNull(),
  valueCents: integer("value_cents").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Instância de plano de manutenção da empresa — a cobertura (1..N projetos)
 *  fica em project_plan_projects; a cota é um pool único compartilhado. */
export const projectPlans = pgTable(
  "project_plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => maintenancePlans.id),
    status: varchar("status", { length: 20 }).notNull().default("active"), // active | pending_payment | cancelled
    /** Forma de cobrança: manual (equipe) | one_time (avulso) | recurring (assinatura). */
    billingMode: varchar("billing_mode", { length: 20 })
      .notNull()
      .default("manual"),
    /** Assinatura Asaas (recurring). */
    asaasSubscriptionId: varchar("asaas_subscription_id", { length: 40 }),
    /** Último ciclo já faturado (one_time). */
    lastBilledPeriodStart: date("last_billed_period_start"),
    /** Início do ciclo mensal corrente (rollover preguiçoso na leitura). */
    currentPeriodStart: date("current_period_start").notNull(),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("project_plans_company_idx").on(t.companyId)],
);

export const maintenanceAlertReceipts = pgTable("maintenance_alert_receipts", {
  projectPlanId: uuid("project_plan_id").notNull().references(() => projectPlans.id, { onDelete: "cascade" }),
  periodStart: date("period_start").notNull(),
  kind: varchar("kind", { length: 20 }).notNull(),
}, (t) => [primaryKey({ columns: [t.projectPlanId, t.periodStart, t.kind] })]);

/** Cobertura do plano: projetos da empresa que consomem o pool compartilhado. */
export const projectPlanProjects = pgTable(
  "project_plan_projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectPlanId: uuid("project_plan_id")
      .notNull()
      .references(() => projectPlans.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("project_plan_projects_unique").on(t.projectPlanId, t.projectId),
    index("project_plan_projects_project_idx").on(t.projectId),
  ],
);

/** Pacote extra adquirido para o plano do projeto (pago ou manual). */
export const projectPlanPackages = pgTable(
  "project_plan_packages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectPlanId: uuid("project_plan_id")
      .notNull()
      .references(() => projectPlans.id, { onDelete: "cascade" }),
    packageId: uuid("package_id").references(() => maintenancePackages.id, {
      onDelete: "set null",
    }),
    // Snapshot do catálogo no momento da compra
    name: varchar("name", { length: 160 }).notNull(),
    adjustments: integer("adjustments").notNull(),
    pages: integer("pages").notNull(),
    valueCents: integer("value_cents").notNull(),
    /** Cobrança gerada na compra; null = adicionado manualmente pelo admin. */
    chargeId: uuid("charge_id").references(() => charges.id, {
      onDelete: "set null",
    }),
    status: varchar("status", { length: 20 })
      .notNull()
      .default("pending_payment"), // pending_payment | active | cancelled
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("project_plan_packages_plan_idx").on(t.projectPlanId),
    index("project_plan_packages_charge_idx").on(t.chargeId),
  ],
);

/**
 * Ledger de consumo de cota — uma linha por demanda que consumiu cota.
 * A demanda é apagada ao virar tarefa, então o consumo fica registrado aqui.
 */
export const projectPlanUsages = pgTable(
  "project_plan_usages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectPlanId: uuid("project_plan_id")
      .notNull()
      .references(() => projectPlans.id, { onDelete: "cascade" }),
    demandId: uuid("demand_id").notNull(), // sem FK: a demanda some na conversão
    /** Projeto que originou o consumo (visão "uso por site"). */
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    /** Pacote consumido; null = consumiu a cota mensal do ciclo. */
    packageId: uuid("package_id").references(() => projectPlanPackages.id, {
      onDelete: "cascade",
    }),
    kind: varchar("kind", { length: 20 }).notNull(), // adjustment | page
    /** Preenchido quando a cota é estornada (recusa/exclusão/edição). */
    releasedAt: timestamp("released_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("project_plan_usages_plan_idx").on(t.projectPlanId),
    index("project_plan_usages_demand_idx").on(t.demandId),
  ],
);

// ─────────────────────────── Orçamentos ───────────────────────────

export const quotes = pgTable(
  "quotes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    number: serial("number").notNull(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 220 }).notNull(),
    notes: text("notes"), // condições, prazos, observações exibidas no orçamento
    /** Escopo do que será desenvolvido/entregue — exibido antes do valor. */
    scope: text("scope"),
    status: quoteStatusEnum("status").notNull().default("draft"),
    validUntil: date("valid_until"),
    discountCents: integer("discount_cents").notNull().default(0),
    discountType: quoteDiscountTypeEnum("discount_type")
      .notNull()
      .default("amount"),
    /** Percentual × 100 quando discountType = "percent" (10,5% = 1050). */
    discountPercentBps: integer("discount_percent_bps").notNull().default(0),
    totalCents: integer("total_cents").notNull().default(0),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    followupOwnerId: uuid("followup_owner_id").references(() => users.id, { onDelete: "set null" }),
    followupOn: date("followup_on"),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    respondedBy: uuid("responded_by").references(() => users.id),
    responseNote: text("response_note"), // comentário/motivo do cliente
    projectId: uuid("project_id").references(() => projects.id), // projeto gerado
    publicToken: uuid("public_token").notNull().defaultRandom(), // link público de aprovação
    version: integer("version").notNull().default(1), // revisão (duplicar = nova versão)
    duplicatedFromId: uuid("duplicated_from_id").references(
      (): AnyPgColumn => quotes.id,
    ),
    respondedName: varchar("responded_name", { length: 160 }), // nome informado no link público
    /** Tipo de serviço solicitado pelo cliente (pedido via portal). */
    serviceId: uuid("service_id").references(() => services.id, {
      onDelete: "set null",
    }),
    /** Prazo desejado informado pelo cliente. */
    desiredDeadline: date("desired_deadline"),
    /** Descrição do pedido, escrita pelo cliente — `notes` é o campo da equipe. */
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("quotes_number_key").on(t.number),
    uniqueIndex("quotes_public_token_key").on(t.publicToken),
    index("quotes_company_idx").on(t.companyId),
    index("quotes_status_idx").on(t.status),
  ],
);

export const quoteFollowupEntries = pgTable("quote_followup_entries", {
  id: uuid("id").primaryKey(),
  quoteId: uuid("quote_id").notNull().references(() => quotes.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  note: text("note").notNull(),
  dueDate: date("due_date").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("quote_followup_entries_quote_idx").on(t.quoteId, t.createdAt)]);

export const quoteItems = pgTable(
  "quote_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id").references(() => services.id, {
      onDelete: "set null",
    }), // serviço do catálogo que originou o item (descrição/preço são snapshot)
    description: text("description").notNull(),
    quantity: numeric("quantity", { precision: 10, scale: 2 }).notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("quote_items_quote_idx").on(t.quoteId)],
);

// ─────────────────────────── Financeiro ───────────────────────────

/** Catálogo de serviços oferecidos (desenvolvimento, manutenção etc.). */
export const services = pgTable("services", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  description: text("description"),
  defaultValueCents: integer("default_value_cents").notNull(),
  billing: serviceBillingEnum("billing").notNull().default("one_time"),
  cycle: subscriptionCycleEnum("cycle").notNull().default("monthly"), // só se recurring
  serviceCode: varchar("service_code", { length: 20 }), // código municipal NFS-e (vazio = padrão do emissor)
  active: boolean("active").notNull().default(true),
  /** Cliente pode solicitar orçamento deste serviço pelo portal. */
  quoteRequestEnabled: boolean("quote_request_enabled").notNull().default(false),
  /** Modelo usado para gerar o projeto na aprovação do orçamento solicitado. */
  projectTemplateId: uuid("project_template_id").references(
    () => projectTemplates.id,
    { onDelete: "set null" },
  ),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Serviço ativado para uma empresa (assinatura no Asaas quando recorrente). */
export const companyServices = pgTable(
  "company_services",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    valueCents: integer("value_cents").notNull(), // valor negociado (override do padrão)
    billingType: chargeBillingTypeEnum("billing_type").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("active"), // active | cancelled
    asaasSubscriptionId: varchar("asaas_subscription_id", { length: 40 }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("company_services_company_idx").on(t.companyId),
    index("company_services_service_idx").on(t.serviceId),
  ],
);

/** Equipe vinculada ao serviço (copiada para o projeto gerado na aprovação). */
export const serviceTeamMembers = pgTable(
  "service_team_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("service_team_members_unique").on(t.serviceId, t.userId)],
);

/** Cobranças (faturas) — avulsas, de orçamento ou geradas por assinatura. */
export const charges = pgTable(
  "charges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    quoteId: uuid("quote_id").references(() => quotes.id, {
      onDelete: "set null",
    }), // fatura originada de orçamento aprovado
    companyServiceId: uuid("company_service_id").references(
      () => companyServices.id,
      { onDelete: "set null" },
    ), // origem recorrente
    /** Instância de plano de manutenção (ativação/renovação do plano). */
    projectPlanId: uuid("project_plan_id").references(() => projectPlans.id, {
      onDelete: "set null",
    }),
    description: text("description").notNull(),
    valueCents: integer("value_cents").notNull(),
    billingType: chargeBillingTypeEnum("billing_type").notNull(),
    dueDate: date("due_date").notNull(),
    status: chargeStatusEnum("status").notNull().default("pending"),
    asaasPaymentId: varchar("asaas_payment_id", { length: 40 }),
    invoiceUrl: text("invoice_url"),
    bankSlipUrl: text("bank_slip_url"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    lastReminderAt: timestamp("last_reminder_at", { withTimezone: true }), // último lembrete enviado
    /** Lembretes enviados depois do vencimento (limite configurável). */
    overdueReminderCount: integer("overdue_reminder_count").notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id), // null = via webhook
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("charges_asaas_payment_key").on(t.asaasPaymentId),
    index("charges_company_idx").on(t.companyId),
    index("charges_status_idx").on(t.status),
    index("charges_due_idx").on(t.dueDate),
  ],
);

// ─────────────────────────── Despesas ───────────────────────────

export const expenseCategories = pgTable("expense_categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 60 }).notNull().unique(),
  color: varchar("color", { length: 20 }).notNull().default("#64748b"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** Data da despesa (competência / vencimento). */
    date: date("date").notNull(),
    description: varchar("description", { length: 300 }).notNull(),
    categoryId: uuid("category_id").references(() => expenseCategories.id, {
      onDelete: "set null",
    }),
    amountCents: integer("amount_cents").notNull(),
    /** Despesa ligada a um cliente/projeto (custo direto). */
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    paid: boolean("paid").notNull().default(true),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("expenses_date_idx").on(t.date),
    index("expenses_category_idx").on(t.categoryId),
    index("expenses_project_idx").on(t.projectId),
  ],
);

/** Notas fiscais de serviço (NFS-e) emitidas via Asaas após o pagamento. */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chargeId: uuid("charge_id")
      .notNull()
      .references(() => charges.id, { onDelete: "cascade" }),
    asaasInvoiceId: varchar("asaas_invoice_id", { length: 40 }),
    status: invoiceStatusEnum("status").notNull().default("scheduled"),
    number: varchar("number", { length: 40 }),
    pdfKey: text("pdf_key"), // PDF da nota no storage interno
    xmlKey: text("xml_key"), // XML da nota no storage interno
    asaasPdfUrl: text("asaas_pdf_url"),
    asaasXmlUrl: text("asaas_xml_url"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("invoices_charge_key").on(t.chargeId), // 1 NF por cobrança
    index("invoices_status_idx").on(t.status),
  ],
);

/** Dedup de webhooks do Asaas (entrega at-least-once). */
export const webhookEvents = pgTable("webhook_events", {
  id: text("id").primaryKey(), // evt_... do Asaas
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Eventos de webhook que falharam no processamento (respondemos 5xx e o
 * Asaas reentrega). Guarda o payload e o erro para diagnóstico sem
 * depender dos logs da plataforma de hospedagem.
 */
export const webhookFailedEvents = pgTable("webhook_failed_events", {
  id: text("id").primaryKey(), // evt_... do Asaas
  event: text("event"),
  payload: jsonb("payload"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─────────────────────────── Cadastro público (aprovação manual) ───────────────────────────

export const clientRegistrations = pgTable(
  "client_registrations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // Empresa
    razaoSocial: varchar("razao_social", { length: 255 }).notNull(),
    nomeFantasia: varchar("nome_fantasia", { length: 255 }),
    personType: personTypeEnum("person_type").notNull().default("pj"),
    cnpj: varchar("cnpj", { length: 18 }),
    telefone: varchar("telefone", { length: 20 }),
    whatsapp: varchar("whatsapp", { length: 20 }),
    email: varchar("email", { length: 255 }),
    site: varchar("site", { length: 255 }),
    logradouro: varchar("logradouro", { length: 255 }),
    numero: varchar("numero", { length: 20 }),
    complemento: varchar("complemento", { length: 120 }),
    bairro: varchar("bairro", { length: 120 }),
    cidade: varchar("cidade", { length: 120 }),
    estado: varchar("estado", { length: 2 }),
    cep: varchar("cep", { length: 9 }),
    mensagem: text("mensagem"), // "conte o que precisa" (opcional)
    // Responsável (será o 1º usuário, admin da empresa)
    userName: varchar("user_name", { length: 160 }).notNull(),
    userEmail: varchar("user_email", { length: 255 }).notNull(),
    userPasswordHash: text("user_password_hash").notNull(),
    userPhone: varchar("user_phone", { length: 20 }),
    userPosition: varchar("user_position", { length: 120 }),
    // Triagem
    status: registrationStatusEnum("status").notNull().default("pendente"),
    reviewNote: text("review_note"),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    approvedCompanyId: uuid("approved_company_id").references(
      () => companies.id,
    ),
    approvedUserId: uuid("approved_user_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("client_registrations_status_created_idx").on(t.status, t.createdAt),
    index("client_registrations_user_email_idx").on(t.userEmail),
  ],
);

// ─────────────────────────── Vendas (funil) ───────────────────────────

/** Dados de rastreamento do lead vindo do site (sem dados pessoais). */
export type LeadMeta = {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  /** Página onde o formulário foi enviado. */
  page?: string;
  referrer?: string;
  /** "api" (formulário próprio do site) ou "formulario" (página pronta). */
  channel?: "api" | "formulario";
};

/**
 * Pessoas de contato de um cliente (não fazem login — os usuários do
 * portal ficam em `users`). Uma empresa pode ter vários contatos.
 */
export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 20 }),
    position: varchar("position", { length: 120 }),
    /** Contato principal da empresa (um por empresa). */
    isPrimary: boolean("is_primary").notNull().default(false),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("contacts_company_idx").on(t.companyId)],
);

/** Etiquetas livres para organizar oportunidades e clientes. */
export const tags = pgTable("tags", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 40 }).notNull().unique(),
  color: varchar("color", { length: 20 }).notNull().default("#64748b"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const dealPipelines = pgTable("deal_pipelines", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 80 }).notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Etapas do funil de vendas (configuráveis em Configurações).
 * isFinal = encerra a oportunidade; isWon (com isFinal) = venda ganha,
 * isFinal sem isWon = perdida.
 */
export const dealStages = pgTable("deal_stages", {
  id: uuid("id").defaultRandom().primaryKey(),
  pipelineId: uuid("pipeline_id").notNull().default(DEFAULT_PIPELINE_ID).references(() => dealPipelines.id),
  name: varchar("name", { length: 80 }).notNull(),
  color: varchar("color", { length: 20 }).notNull().default("#00d164"),
  position: integer("position").notNull().default(0),
  isFinal: boolean("is_final").notNull().default(false),
  isWon: boolean("is_won").notNull().default(false),
  /** Chance de fechar (%) de uma oportunidade nesta etapa — previsão ponderada. */
  probability: integer("probability").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}, (t) => [
  uniqueIndex("deal_stages_pipeline_name_idx").on(t.pipelineId, t.name),
  uniqueIndex("deal_stages_pipeline_stage_idx").on(t.pipelineId, t.id),
]);

/**
 * Oportunidade de venda (lead no funil). Pode existir sem empresa
 * cadastrada — o contato vira cliente quando a venda é ganha.
 */
export const deals = pgTable(
  "deals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    number: serial("number").notNull(),
    title: varchar("title", { length: 220 }).notNull(),
    // Contato (lead ainda não é cliente)
    contactName: varchar("contact_name", { length: 160 }).notNull(),
    contactEmail: varchar("contact_email", { length: 255 }),
    contactPhone: varchar("contact_phone", { length: 20 }),
    contactCompany: varchar("contact_company", { length: 255 }),
    contactPosition: varchar("contact_position", { length: 120 }),
    /** Empresa cliente vinculada (existente ou criada na conversão). */
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    /** Pessoa de contato do cliente vinculada (quando há empresa). */
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    pipelineId: uuid("pipeline_id").notNull().default(DEFAULT_PIPELINE_ID).references(() => dealPipelines.id),
    stageId: uuid("stage_id").references(() => dealStages.id, {
      onDelete: "set null",
    }),
    source: dealSourceEnum("source").notNull().default("outro"),
    /** Valor estimado em centavos. */
    valueCents: integer("value_cents").notNull().default(0),
    /** Valor mensal recorrente (plano) em vez de venda única. */
    recurring: boolean("recurring").notNull().default(false),
    serviceId: uuid("service_id").references(() => services.id, {
      onDelete: "set null",
    }),
    ownerId: uuid("owner_id").references(() => users.id, {
      onDelete: "set null",
    }),
    expectedCloseDate: date("expected_close_date"),
    /** Próximo contato agendado (follow-up). */
    nextContactAt: timestamp("next_contact_at", { withTimezone: true }),
    /** Último contato registrado com o lead. */
    lastContactAt: timestamp("last_contact_at", { withTimezone: true }),
    /** Último lembrete de retorno enviado (evita duplicar no mesmo dia). */
    followUpRemindedAt: timestamp("follow_up_reminded_at", {
      withTimezone: true,
    }),
    notes: text("notes"),
    /** Origem do lead capturado (UTM, página, referrer). */
    leadMeta: jsonb("lead_meta").$type<LeadMeta>(),
    lostReason: text("lost_reason"),
    quoteId: uuid("quote_id").references(() => quotes.id, {
      onDelete: "set null",
    }),
    /** Ordem do cartão dentro da coluna do kanban. */
    position: integer("position").notNull().default(0),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("deals_number_key").on(t.number),
    index("deals_pipeline_idx").on(t.pipelineId),
    foreignKey({ name: "deals_pipeline_stage_fk", columns: [t.pipelineId, t.stageId], foreignColumns: [dealStages.pipelineId, dealStages.id] }),
    index("deals_stage_idx").on(t.stageId, t.position),
    index("deals_owner_idx").on(t.ownerId),
    index("deals_company_idx").on(t.companyId),
    index("deals_next_contact_idx").on(t.nextContactAt),
  ],
);

export const dealTags = pgTable(
  "deal_tags",
  {
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.dealId, t.tagId] }),
    index("deal_tags_tag_idx").on(t.tagId),
  ],
);

export const companyTags = pgTable(
  "company_tags",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.tagId] }),
    index("company_tags_tag_idx").on(t.tagId),
  ],
);

/** Reuniões com leads/clientes (aparecem na agenda). */
export const meetings = pgTable(
  "meetings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: varchar("title", { length: 220 }).notNull(),
    dealId: uuid("deal_id").references(() => deals.id, {
      onDelete: "cascade",
    }),
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    /** Endereço ou link da chamada (Meet, Zoom, Teams…). */
    location: varchar("location", { length: 500 }),
    status: meetingStatusEnum("status").notNull().default("agendada"),
    notes: text("notes"),
    /** Resumo do que foi conversado (preenchido ao concluir). */
    outcome: text("outcome"),
    ownerId: uuid("owner_id").references(() => users.id, {
      onDelete: "set null",
    }),
    googleOrganizerId: uuid("google_organizer_id").references(() => users.id, { onDelete: "set null" }),
    googleAccountSub: text("google_account_sub"),
    googleMeetUrl: text("google_meet_url"),
    googleRevision: integer("google_revision").notNull().default(0),
    googleSyncPending: boolean("google_sync_pending").notNull().default(false),
    googleInvite: boolean("google_invite").notNull().default(false),
    /** Primeiro convidado, mantido para compatibilidade com agendamentos antigos. */
    guestEmail: varchar("guest_email", { length: 255 }),
    guestEmails: text("guest_emails").array().notNull().default(sql`'{}'::text[]`),
    emailInvite: boolean("email_invite").notNull().default(false),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("meetings_starts_idx").on(t.startsAt),
    index("meetings_deal_idx").on(t.dealId),
    index("meetings_owner_idx").on(t.ownerId),
  ],
);

export const meetingActions = pgTable("meeting_actions", {
  id: uuid("id").defaultRandom().primaryKey(),
  meetingId: uuid("meeting_id").notNull().references(() => meetings.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 220 }).notNull(),
  dueDate: date("due_date").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  revision: integer("revision").notNull().default(0),
}, (t) => [index("meeting_actions_meeting_idx").on(t.meetingId)]);

export const meetingActionAssignees = pgTable("meeting_action_assignees", {
  actionId: uuid("action_id").notNull().references(() => meetingActions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, (t) => [
  primaryKey({ columns: [t.actionId, t.userId] }),
  index("meeting_action_assignees_user_idx").on(t.userId),
]);

// ─────────────────────────── Links temporários ───────────────────────────

export const projectLinks = pgTable(
  "project_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    description: varchar("description", { length: 255 }),
    version: varchar("version", { length: 40 }),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("project_links_project_idx").on(t.projectId)],
);

// ─────────────────────────── Atividades (timeline + histórico) ───────────────────────────

export const activities = pgTable(
  "activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: uuid("actor_id").references(() => users.id),
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "cascade",
    }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    entityType: varchar("entity_type", { length: 40 }).notNull(), // project | milestone | task | comment | attachment | demand | link | company
    entityId: uuid("entity_id"),
    action: varchar("action", { length: 60 }).notNull(), // ex.: project.created, task.status_changed
    metadata: jsonb("metadata"), // valores antes/depois, títulos etc.
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("activities_project_idx").on(t.projectId, t.createdAt),
    index("activities_company_idx").on(t.companyId, t.createdAt),
    index("activities_entity_idx").on(t.entityType, t.entityId),
  ],
);

// ─────────────────────────── Notificações internas ───────────────────────────

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 60 }).notNull(),
    title: varchar("title", { length: 220 }).notNull(),
    body: text("body"),
    href: text("href"),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "cascade" }),
    scopeRecorded: boolean("scope_recorded").notNull().default(false),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.readAt)],
);

// ─────────────────────────── Configurações da aplicação ───────────────────────────

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const automationRuns = pgTable("automation_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  kind: text("kind").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  found: integer("found").notNull().default(0),
  failures: integer("failures").notNull().default(0),
  notices: jsonb("notices").$type<{
    userId: string;
    channel: "crm" | "email";
    status: "sent" | "failed";
  }[]>().notNull().default([]),
}, (t) => [index("automation_runs_started_idx").on(t.startedAt)]);

// ─────────────────────────── Recuperação de senha ───────────────────────────

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256 do token enviado por e-mail (o token puro nunca é gravado). */
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("password_reset_tokens_hash_idx").on(t.tokenHash)],
);

// ─────────────────────────── Relations ───────────────────────────

export const companiesRelations = relations(companies, ({ many }) => ({
  users: many(users),
  admins: many(adminCompanyAssignments),
  projects: many(projects),
  demands: many(demands),
  activities: many(activities),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  company: one(companies, {
    fields: [users.companyId],
    references: [companies.id],
  }),
  assignments: many(adminCompanyAssignments),
  projectMemberships: many(projectMembers),
  comments: many(comments),
  notifications: many(notifications),
}));

export const adminCompanyAssignmentsRelations = relations(
  adminCompanyAssignments,
  ({ one }) => ({
    admin: one(users, {
      fields: [adminCompanyAssignments.adminId],
      references: [users.id],
    }),
    company: one(companies, {
      fields: [adminCompanyAssignments.companyId],
      references: [companies.id],
    }),
  }),
);

export const projectsRelations = relations(projects, ({ one, many }) => ({
  company: one(companies, {
    fields: [projects.companyId],
    references: [companies.id],
  }),
  status: one(projectStatuses, {
    fields: [projects.statusId],
    references: [projectStatuses.id],
  }),
  owner: one(users, { fields: [projects.ownerId], references: [users.id] }),
  members: many(projectMembers),
  milestones: many(milestones),
  tasks: many(tasks),
  links: many(projectLinks),
  attachments: many(attachments),
  activities: many(activities),
}));

export const projectMembersRelations = relations(projectMembers, ({ one }) => ({
  project: one(projects, {
    fields: [projectMembers.projectId],
    references: [projects.id],
  }),
  user: one(users, { fields: [projectMembers.userId], references: [users.id] }),
}));

export const milestonesRelations = relations(milestones, ({ one, many }) => ({
  project: one(projects, {
    fields: [milestones.projectId],
    references: [projects.id],
  }),
  owner: one(users, { fields: [milestones.ownerId], references: [users.id] }),
  tasks: many(tasks),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  project: one(projects, {
    fields: [tasks.projectId],
    references: [projects.id],
  }),
  milestone: one(milestones, {
    fields: [tasks.milestoneId],
    references: [milestones.id],
  }),
  status: one(taskStatuses, {
    fields: [tasks.statusId],
    references: [taskStatuses.id],
  }),
  owner: one(users, { fields: [tasks.ownerId], references: [users.id] }),
  checklist: many(taskChecklistItems),
  comments: many(comments),
  attachments: many(attachments),
}));

export const taskChecklistItemsRelations = relations(
  taskChecklistItems,
  ({ one }) => ({
    task: one(tasks, {
      fields: [taskChecklistItems.taskId],
      references: [tasks.id],
    }),
  }),
);

export const commentsRelations = relations(comments, ({ one }) => ({
  task: one(tasks, { fields: [comments.taskId], references: [tasks.id] }),
  author: one(users, { fields: [comments.authorId], references: [users.id] }),
}));

export const attachmentsRelations = relations(attachments, ({ one }) => ({
  project: one(projects, {
    fields: [attachments.projectId],
    references: [projects.id],
  }),
  task: one(tasks, { fields: [attachments.taskId], references: [tasks.id] }),
  quote: one(quotes, {
    fields: [attachments.quoteId],
    references: [quotes.id],
  }),
  uploader: one(users, {
    fields: [attachments.uploadedBy],
    references: [users.id],
  }),
}));

export const demandsRelations = relations(demands, ({ one }) => ({
  company: one(companies, {
    fields: [demands.companyId],
    references: [companies.id],
  }),
  author: one(users, { fields: [demands.createdBy], references: [users.id] }),
  project: one(projects, {
    fields: [demands.projectId],
    references: [projects.id],
  }),
}));

export const quotesRelations = relations(quotes, ({ one, many }) => ({
  company: one(companies, {
    fields: [quotes.companyId],
    references: [companies.id],
  }),
  creator: one(users, { fields: [quotes.createdBy], references: [users.id] }),
  responder: one(users, {
    fields: [quotes.respondedBy],
    references: [users.id],
  }),
  project: one(projects, {
    fields: [quotes.projectId],
    references: [projects.id],
  }),
  service: one(services, {
    fields: [quotes.serviceId],
    references: [services.id],
  }),
  items: many(quoteItems),
}));

export const quoteItemsRelations = relations(quoteItems, ({ one }) => ({
  quote: one(quotes, {
    fields: [quoteItems.quoteId],
    references: [quotes.id],
  }),
}));

export const servicesRelations = relations(services, ({ many }) => ({
  companyServices: many(companyServices),
}));

export const companyServicesRelations = relations(
  companyServices,
  ({ one, many }) => ({
    company: one(companies, {
      fields: [companyServices.companyId],
      references: [companies.id],
    }),
    service: one(services, {
      fields: [companyServices.serviceId],
      references: [services.id],
    }),
    charges: many(charges),
  }),
);

export const serviceTeamMembersRelations = relations(
  serviceTeamMembers,
  ({ one }) => ({
    service: one(services, {
      fields: [serviceTeamMembers.serviceId],
      references: [services.id],
    }),
    user: one(users, {
      fields: [serviceTeamMembers.userId],
      references: [users.id],
    }),
  }),
);

export const chargesRelations = relations(charges, ({ one }) => ({
  company: one(companies, {
    fields: [charges.companyId],
    references: [companies.id],
  }),
  quote: one(quotes, { fields: [charges.quoteId], references: [quotes.id] }),
  companyService: one(companyServices, {
    fields: [charges.companyServiceId],
    references: [companyServices.id],
  }),
  creator: one(users, { fields: [charges.createdBy], references: [users.id] }),
}));

export const invoicesRelations = relations(invoices, ({ one }) => ({
  charge: one(charges, {
    fields: [invoices.chargeId],
    references: [charges.id],
  }),
}));

export const projectLinksRelations = relations(projectLinks, ({ one }) => ({
  project: one(projects, {
    fields: [projectLinks.projectId],
    references: [projects.id],
  }),
}));

export const activitiesRelations = relations(activities, ({ one }) => ({
  actor: one(users, { fields: [activities.actorId], references: [users.id] }),
  project: one(projects, {
    fields: [activities.projectId],
    references: [projects.id],
  }),
  company: one(companies, {
    fields: [activities.companyId],
    references: [companies.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, { fields: [notifications.userId], references: [users.id] }),
}));

// ─────────────────────────── Visualizações salvas ───────────────────────────

export const savedViews = pgTable(
  "saved_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    entity: varchar("entity", { length: 40 }).notNull(),
    filters: jsonb("filters").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("saved_views_user_entity_name_idx").on(t.userId, t.entity, t.name),
    index("saved_views_user_entity_idx").on(t.userId, t.entity),
  ],
);

export const savedViewsRelations = relations(savedViews, ({ one }) => ({
  user: one(users, { fields: [savedViews.userId], references: [users.id] }),
}));

// ─────────────────────────── Tipos ───────────────────────────

export type Company = typeof companies.$inferSelect;
export type NewCompany = typeof companies.$inferInsert;
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type ProjectStatus = typeof projectStatuses.$inferSelect;
export type TaskStatus = typeof taskStatuses.$inferSelect;
export type Milestone = typeof milestones.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type TaskRecurrenceRule = typeof taskRecurrenceRules.$inferSelect;
export type TaskChecklistItem = typeof taskChecklistItems.$inferSelect;
export type TimeEntry = typeof timeEntries.$inferSelect;
export type ProjectTemplate = typeof projectTemplates.$inferSelect;
export type ProjectTemplateMilestone =
  typeof projectTemplateMilestones.$inferSelect;
export type ProjectTemplateTask = typeof projectTemplateTasks.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type Attachment = typeof attachments.$inferSelect;
export type Demand = typeof demands.$inferSelect;
export type MaintenancePlan = typeof maintenancePlans.$inferSelect;
export type MaintenancePackage = typeof maintenancePackages.$inferSelect;
export type ProjectPlan = typeof projectPlans.$inferSelect;
export type ProjectPlanProject = typeof projectPlanProjects.$inferSelect;
export type ProjectPlanPackage = typeof projectPlanPackages.$inferSelect;
export type ProjectPlanUsage = typeof projectPlanUsages.$inferSelect;
export type Quote = typeof quotes.$inferSelect;
export type NewQuote = typeof quotes.$inferInsert;
export type QuoteItem = typeof quoteItems.$inferSelect;
export type NewQuoteItem = typeof quoteItems.$inferInsert;
export type Service = typeof services.$inferSelect;
export type NewService = typeof services.$inferInsert;
export type CompanyService = typeof companyServices.$inferSelect;
export type Charge = typeof charges.$inferSelect;
export type Expense = typeof expenses.$inferSelect;
export type DemandMessage = typeof demandMessages.$inferSelect;
export type ReplyTemplate = typeof replyTemplates.$inferSelect;
export type KbArticle = typeof kbArticles.$inferSelect;
export type ExpenseCategory = typeof expenseCategories.$inferSelect;
export type NewCharge = typeof charges.$inferInsert;
export type Invoice = typeof invoices.$inferSelect;
export type NewInvoice = typeof invoices.$inferInsert;
export type ClientRegistration = typeof clientRegistrations.$inferSelect;
export type NewClientRegistration = typeof clientRegistrations.$inferInsert;
export type ProjectLink = typeof projectLinks.$inferSelect;
export type Activity = typeof activities.$inferSelect;
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type AppSetting = typeof appSettings.$inferSelect;
export type SavedView = typeof savedViews.$inferSelect;
export type DealStage = typeof dealStages.$inferSelect;
export type Deal = typeof deals.$inferSelect;
export type NewDeal = typeof deals.$inferInsert;
export type Meeting = typeof meetings.$inferSelect;
export type Contact = typeof contacts.$inferSelect;
export type Tag = typeof tags.$inferSelect;
export type NewSavedView = typeof savedViews.$inferInsert;

export const googleCalendarAccounts = pgTable("google_calendar_accounts", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  subject: text("subject").notNull(),
  email: text("email").notNull(),
  refreshToken: text("refresh_token").notNull(),
});
