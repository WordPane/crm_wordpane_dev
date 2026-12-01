import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";
import { ArrowLeft, FolderKanban, Inbox, Pencil, Plus, Target, UserRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CompanyStatusChip, StatusColorChip } from "@/components/chips";
import { CompanyForm } from "@/components/companies/company-form";
import { getAutomationSettings } from "@/lib/automations/settings";
import { CompanyPlanSection } from "@/components/companies/company-plan-section";
import { CompanyUsersSection } from "@/components/companies/company-users-section";
import { CompanyTagPicker } from "@/components/companies/company-tag-picker";
import { ContactsTable } from "@/components/contacts/contacts-table";
import { LeadScoreBadge } from "@/components/deals/lead-score";
import { DemandList } from "@/components/demands/demand-list";
import { ProjectsTable } from "@/components/projects/projects-table";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RecordSummary } from "@/components/records/record-summary";
import { RecordTabs } from "@/components/records/record-tabs";
import { TabsContent } from "@/components/ui/tabs";
import {
  ForbiddenError,
  requireUser,
} from "@/lib/access/permissions";
import {
  getCompany,
  listCompanyAdmins,
  listCompanyUsers,
} from "@/lib/queries/companies";
import { listCompanyContacts } from "@/lib/queries/contacts";
import { listDeals, listDealStages } from "@/lib/queries/deals";
import { listDemands, listScopedMilestones } from "@/lib/queries/demands";
import {
  getCompanyPlanInstances,
  listActiveMaintenancePackages,
  listActiveMaintenancePlans,
} from "@/lib/queries/maintenance";
import { listProjects } from "@/lib/queries/projects";
import { listTags, tagsByCompany } from "@/lib/queries/tags";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils/format";
import { companyToFormValues } from "@/lib/validations/company";

export const metadata: Metadata = { title: "Detalhes do cliente" };

const TABS = [
  "dados",
  "contatos",
  "vendas",
  "usuarios",
  "projetos",
  "demandas",
  "manutencao",
] as const;
type TabValue = (typeof TABS)[number];

function isTab(value: string | undefined): value is TabValue {
  return TABS.includes(value as TabValue);
}

export default async function CompanyDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "clientes");

  const { id } = await params;
  const { tab } = await searchParams;
  const tabValue = Array.isArray(tab) ? tab[0] : tab;
  const allowedTabs: Record<TabValue, boolean> = {
    dados: true, usuarios: true,
    contatos: hasTeamModule(user, "contatos"), vendas: hasTeamModule(user, "vendas"),
    projetos: hasTeamModule(user, "projetos"), demandas: hasTeamModule(user, "demandas"),
    manutencao: hasTeamModule(user, "financeiro"),
  };
  const canTasks = hasTeamModule(user, "tarefas");
  const activeTab: TabValue = isTab(tabValue) && allowedTabs[tabValue] ? tabValue : "dados";

  let company;
  try {
    company = await getCompany(user, id);
  } catch (error) {
    if (error instanceof ForbiddenError) notFound();
    throw error;
  }
  if (!company) notFound();

  const [companyUsers, admins, companyProjects, companyDemands, milestones, planInstances, maintenancePlans, maintenancePackages, contacts, companyDeals, stages, allTags, companyTagMap] =
    await Promise.all([
      listCompanyUsers(user, id),
      user.role === "super_admin"
        ? listCompanyAdmins(id)
        : Promise.resolve(null),
      allowedTabs.projetos || allowedTabs.manutencao || (allowedTabs.demandas && canTasks) ? listProjects(user, { companyId: id }) : [],
      allowedTabs.demandas ? listDemands(user, { companyId: id }) : [],
      allowedTabs.demandas && canTasks ? listScopedMilestones(user) : [],
      allowedTabs.manutencao ? getCompanyPlanInstances(user, id) : [],
      allowedTabs.manutencao ? listActiveMaintenancePlans(user) : [],
      allowedTabs.manutencao ? listActiveMaintenancePackages() : [],
      allowedTabs.contatos ? listCompanyContacts(user, id) : [],
      allowedTabs.vendas ? listDeals(user, { companyId: id }) : [],
      listDealStages(),
      listTags(),
      tagsByCompany([id]),
    ]);
  const lowQuotaThreshold = allowedTabs.manutencao ? (await getAutomationSettings()).maintenanceThreshold : 0;
  const stageById = new Map(stages.map((s) => [s.id, s]));
  const nextContact = companyDeals
    .filter(deal => deal.nextContactAt && !stageById.get(deal.stageId ?? "")?.isFinal)
    .sort((left, right) => left.nextContactAt!.getTime() - right.nextContactAt!.getTime())[0];
  const nextProject = companyProjects
    .filter(project => !project.status?.isFinal && !project.completedAt && project.dueDate)
    .sort((left, right) => left.dueDate!.localeCompare(right.dueDate!))[0];
  const contact = contacts.find(person => person.isPrimary) ?? companyUsers.find(person => person.isCompanyAdmin && person.status === "active");
  const tabs = [
    { id: "dados", label: "Dados" },
    { id: "contatos", label: "Contatos", badge: contacts.length },
    { id: "vendas", label: "Oportunidades", badge: companyDeals.length, secondary: true },
    { id: "usuarios", label: "Usuários do portal", secondary: true },
    { id: "projetos", label: "Projetos" },
    { id: "demandas", label: "Demandas", secondary: true },
    { id: "manutencao", label: "Manutenção", secondary: true },
  ].filter(section => allowedTabs[section.id as TabValue]);

  return (
    <div className="min-w-0 space-y-6 wrap-anywhere">
      {/* ─── Header ─── */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-full space-y-2">
          <Link
            href="/admin/clientes"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            Voltar para clientes
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">
              {company.nomeFantasia || company.razaoSocial}
            </h1>
            <CompanyStatusChip status={company.status} />
          </div>
          {company.cnpj && (
            <p className="text-sm text-muted-foreground">
              {company.personType === "pf" ? "CPF" : "CNPJ"} {company.cnpj}
            </p>
          )}
          <CompanyTagPicker
            companyId={company.id}
            value={companyTagMap.get(company.id) ?? []}
            allTags={allTags}
          />
        </div>
        <Button
          variant="outline"
          render={<Link href={`/admin/clientes/${id}?tab=dados`} />}
        >
          <Pencil />
          Editar
        </Button>
      </div>

      <RecordSummary fields={[
        { label: "Contato principal", value: contact?.name || company.email || company.whatsapp || "—" },
        { label: "Local", value: [company.cidade, company.estado].filter(Boolean).join(" / ") || "—" },
        ...(allowedTabs.projetos ? [{
          label: "Próxima entrega", value: nextProject ? <Link className="hover:text-primary" href={`/admin/projetos/${nextProject.id}`}>
            {formatDate(nextProject.dueDate)} · {nextProject.name}
          </Link> : "—",
        }] : []),
        ...(allowedTabs.vendas ? [{
          label: "Próximo retorno", value: nextContact ? <Link className="hover:text-primary" href={`/admin/vendas/${nextContact.id}`}>
            {formatDateTime(nextContact.nextContactAt)} · {nextContact.title}
          </Link> : "—",
        }] : []),
      ]} />
      <RecordTabs key={tabValue ?? ""} initialTab={activeTab} tabs={tabs} label="Seções do cliente">
        <TabsContent value="dados" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Dados da empresa</CardTitle>
              <CardDescription>
                Informações cadastrais do cliente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CompanyForm
                mode="edit"
                companyId={company.id}
                defaultValues={companyToFormValues(company)}
              />

              {admins && (
                <div className="mt-8 border-t border-border pt-5">
                  <h3 className="text-sm font-semibold">Equipe responsável</h3>
                  {admins.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Nenhum admin atribuído a esta empresa.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {admins.map((a) => (
                        <li
                          key={a.id}
                          className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm"
                        >
                          <UserRound className="size-4 text-muted-foreground" />
                          <span className="font-medium">{a.name}</span>
                          <span className="text-muted-foreground">
                            ({a.email})
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-3 text-xs text-muted-foreground">
                    Gerencie as atribuições em Equipe → Empresas atribuídas.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {allowedTabs.contatos && (<TabsContent value="contatos" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Contatos</CardTitle>
              <CardDescription>
                Pessoas com quem você fala neste cliente. A estrela marca o
                contato principal.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ContactsTable
                contacts={contacts}
                companyId={company.id}
                emptyText="Nenhum contato ainda. Adicione as pessoas que decidem e acompanham o projeto."
              />
            </CardContent>
          </Card>
        </TabsContent>)}

        {allowedTabs.vendas && (<TabsContent value="vendas" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Oportunidades</CardTitle>
              <CardDescription>
                Negociações abertas e encerradas com este cliente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {companyDeals.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-12 text-center">
                  <Target className="size-10 text-muted-foreground/40" />
                  <p className="text-sm text-muted-foreground">
                    Nenhuma oportunidade com este cliente.
                  </p>
                  <Button size="sm" variant="outline" render={<Link href="/admin/vendas" />}>
                    Ir para o funil de vendas
                  </Button>
                </div>
              ) : (
                <Table responsive>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Oportunidade</TableHead>
                      <TableHead>Etapa</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead>Previsão</TableHead>
                      <TableHead>Responsável</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {companyDeals.map((d) => {
                      const stage = d.stageId ? stageById.get(d.stageId) : undefined;
                      return (
                        <TableRow key={d.id}>
                          <TableCell>
                            <Link
                              href={`/admin/vendas/${d.id}`}
                              className="font-medium hover:text-primary"
                            >
                              {d.title}
                            </Link>
                            <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              {d.contactName}
                              {d.score && <LeadScoreBadge score={d.score} />}
                            </span>
                          </TableCell>
                          <TableCell label="Etapa">
                            {stage ? (
                              <StatusColorChip name={stage.name} color={stage.color} />
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell label="Valor" className="text-right tabular-nums">
                            {formatCurrency(d.valueCents)}
                            {d.recurring && (
                              <span className="text-xs text-muted-foreground">/mês</span>
                            )}
                          </TableCell>
                          <TableCell label="Previsão" className="text-muted-foreground">
                            {d.expectedCloseDate ? formatDate(d.expectedCloseDate) : "—"}
                          </TableCell>
                          <TableCell label="Responsável" className="text-muted-foreground">
                            {d.ownerName ?? "—"}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>)}

        <TabsContent value="usuarios" className="pt-4">
          <CompanyUsersSection
            companyId={company.id}
            users={companyUsers}
            canImpersonate={user.role === "super_admin"}
          />
        </TabsContent>

        {allowedTabs.projetos && (<TabsContent value="projetos" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Projetos da empresa</CardTitle>
              <CardDescription>
                {companyProjects.length}{" "}
                {companyProjects.length === 1
                  ? "projeto vinculado"
                  : "projetos vinculados"}{" "}
                a esta empresa.
              </CardDescription>
              <CardAction>
                <Button
                  size="sm"
                  render={<Link href={`/admin/projetos/novo?empresa=${id}`} />}
                >
                  <Plus />
                  Novo projeto
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              {companyProjects.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-12 text-center">
                  <FolderKanban className="size-10 text-muted-foreground/40" />
                  <p className="text-sm font-medium">
                    Nenhum projeto para esta empresa
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Crie o primeiro projeto vinculado a este cliente.
                  </p>
                </div>
              ) : (
                <ProjectsTable items={companyProjects} showCompany={false} />
              )}
            </CardContent>
          </Card>
        </TabsContent>)}

        {allowedTabs.demandas && (<TabsContent value="demandas" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Demandas da empresa</CardTitle>
              <CardDescription>
                {companyDemands.length}{" "}
                {companyDemands.length === 1
                  ? "demanda enviada"
                  : "demandas enviadas"}{" "}
                por este cliente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {companyDemands.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-12 text-center">
                  <Inbox className="size-10 text-muted-foreground/40" />
                  <p className="text-sm font-medium">
                    Nenhuma demanda para esta empresa
                  </p>
                  <p className="text-sm text-muted-foreground">
                    As demandas enviadas pelo portal do cliente aparecem aqui.
                  </p>
                </div>
              ) : (
                <DemandList
                  canOpenCompany
                  canOpenProjects={allowedTabs.projetos}
                  canTasks={canTasks}
                  demands={companyDemands}
                  projects={companyProjects.map((p) => ({
                    id: p.id,
                    name: p.name,
                    companyId: p.companyId,
                  }))}
                  milestones={milestones}
                  showCompany={false}
                  canManage={user.role === "super_admin"}
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>)}
        {allowedTabs.manutencao && (<TabsContent value="manutencao" className="pt-4">
          <CompanyPlanSection
            companyId={company.id}
            instances={planInstances}
            lowQuotaThreshold={lowQuotaThreshold}
            companyProjects={companyProjects.map((p) => ({
              id: p.id,
              name: p.name,
            }))}
            plans={maintenancePlans}
            packages={maintenancePackages}
          />
        </TabsContent>)}
      </RecordTabs>
    </div>
  );
}
