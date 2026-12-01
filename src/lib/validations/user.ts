import { z } from "zod";
import { teamModuleIds } from "@/lib/access/team-modules";

export const userStatuses = ["active", "invited", "suspended"] as const;
export const teamRoles = ["admin", "super_admin"] as const;

/** Campo de texto opcional: aceita vazio (""), limita o tamanho. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres.`)
    .optional()
    .or(z.literal(""));

// bcrypt considera no máximo 72 bytes de senha
const passwordCreate = z
  .string()
  .min(6, "A senha deve ter ao menos 6 caracteres.")
  .max(72, "Máximo de 72 caracteres.");

const passwordUpdate = z
  .string()
  .min(6, "A senha deve ter ao menos 6 caracteres.")
  .max(72, "Máximo de 72 caracteres.")
  .optional()
  .or(z.literal(""));

/** Criação do primeiro super admin (wizard /setup de novas instâncias). */
export const bootstrapAdminSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Informe o nome.")
    .max(120, "Máximo de 120 caracteres."),
  email: z.email("Informe um e-mail válido.").max(255),
  password: passwordCreate,
});

export type BootstrapAdminValues = z.infer<typeof bootstrapAdminSchema>;

const baseUserFields = {
  name: z
    .string()
    .trim()
    .min(1, "Nome é obrigatório.")
    .max(160, "Máximo de 160 caracteres."),
  email: z.email("Informe um e-mail válido.").max(255, "Máximo de 255 caracteres."),
  position: optionalText(120),
  status: z.enum(userStatuses),
};

// ─────────────────────────── Usuários de empresas (portal) ───────────────────────────

export const companyUserCreateSchema = z.object({
  ...baseUserFields,
  phone: optionalText(20),
  password: passwordCreate,
  isCompanyAdmin: z.boolean(),
});

export const companyUserUpdateSchema = companyUserCreateSchema.extend({
  password: passwordUpdate,
});

export type CompanyUserCreateValues = z.infer<typeof companyUserCreateSchema>;
export type CompanyUserUpdateValues = z.infer<typeof companyUserUpdateSchema>;

// ─────────────────────────── Equipe interna ───────────────────────────

export const teamAccessSchema = z.object({
  companyMode: z.enum(["selected", "all", "legacy"]),
  companyIds: z.array(z.uuid("Cliente inválido.")),
  allowedModules: z.array(z.enum(teamModuleIds)).nullable(),
});

export type TeamAccessValues = z.infer<typeof teamAccessSchema>;

export const teamMemberCreateSchema = z.object({
  ...baseUserFields,
  role: z.enum(teamRoles),
  password: passwordCreate,
  access: teamAccessSchema.optional(),
});

export const teamMemberUpdateSchema = teamMemberCreateSchema.extend({
  password: passwordUpdate,
  expectedUpdatedAt: z.iso.datetime().optional(),
});

export type TeamMemberCreateValues = z.infer<typeof teamMemberCreateSchema>;
export type TeamMemberUpdateValues = z.infer<typeof teamMemberUpdateSchema>;

export const adminAssignmentsSchema = z.object({
  adminId: z.uuid("ID inválido."),
  companyIds: z.array(z.uuid("ID inválido.")).max(1000),
});
