/**
 * Pontuação de leads (0–100): quanto o lead parece pronto para comprar,
 * a partir dos dados que o CRM já tem. Função pura — roda no servidor e
 * no navegador, e devolve os motivos para mostrar ao vendedor.
 */

export type LeadScoreLevel = "quente" | "morno" | "frio";

export type LeadScore = {
  score: number;
  level: LeadScoreLevel;
  reasons: { label: string; points: number }[];
};

export type LeadScoreInput = {
  contactEmail: string | null;
  contactPhone: string | null;
  companyId: string | null;
  contactCompany: string | null;
  valueCents: number;
  source: string;
  lastContactAt: Date | string | null;
  nextContactAt: Date | string | null;
  createdAt: Date | string;
  hasUpcomingMeeting: boolean;
  /** Chance de fechar da etapa atual (0–100). */
  stageProbability: number;
};

const DAY = 24 * 60 * 60 * 1000;

const SOURCE_POINTS: Record<string, number> = {
  indicacao: 20,
  cliente_atual: 20,
  site: 10,
  whatsapp: 10,
  google: 10,
  instagram: 8,
  linkedin: 8,
  evento: 5,
  prospeccao: 3,
};

const SOURCE_LABELS: Record<string, string> = {
  indicacao: "Veio por indicação",
  cliente_atual: "Já é cliente",
  site: "Procurou pelo site",
  whatsapp: "Chamou no WhatsApp",
  google: "Veio do Google",
  instagram: "Veio do Instagram",
  linkedin: "Veio do LinkedIn",
  evento: "Conheceu em evento",
  prospeccao: "Prospecção ativa",
};

function time(value: Date | string | null): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

export function scoreLevel(score: number): LeadScoreLevel {
  if (score >= 60) return "quente";
  if (score >= 35) return "morno";
  return "frio";
}

export const leadScoreLabels: Record<LeadScoreLevel, string> = {
  quente: "Quente",
  morno: "Morno",
  frio: "Frio",
};

export function scoreLead(input: LeadScoreInput, now: number = Date.now()): LeadScore {
  const reasons: { label: string; points: number }[] = [];
  const add = (label: string, points: number) => {
    if (points !== 0) reasons.push({ label, points });
  };

  if (input.contactEmail) add("Tem e-mail", 8);
  if (input.contactPhone) add("Tem telefone/WhatsApp", 8);
  if (input.companyId || input.contactCompany) add("Empresa identificada", 4);
  if (input.valueCents > 0) add("Valor estimado informado", 10);

  const sourcePoints = SOURCE_POINTS[input.source] ?? 0;
  if (sourcePoints) add(SOURCE_LABELS[input.source] ?? "Origem", sourcePoints);

  const last = time(input.lastContactAt);
  if (last !== null) {
    const days = (now - last) / DAY;
    if (days <= 7) add("Conversou nos últimos 7 dias", 15);
    else if (days <= 30) add("Conversou no último mês", 5);
    else add("Sem conversa há mais de 30 dias", -10);
  } else {
    const created = time(input.createdAt) ?? now;
    if ((now - created) / DAY > 7) add("Nenhum contato registrado", -10);
  }

  if (input.hasUpcomingMeeting) add("Reunião agendada", 15);

  const next = time(input.nextContactAt);
  if (next !== null && next < now) add("Retorno atrasado", -10);

  const stagePoints = Math.round(Math.min(100, Math.max(0, input.stageProbability)) / 5);
  if (stagePoints) add("Avanço no funil", stagePoints);

  const score = Math.max(
    0,
    Math.min(100, reasons.reduce((sum, r) => sum + r.points, 0)),
  );
  return { score, level: scoreLevel(score), reasons };
}
