import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

import { PriorityChip, StatusColorChip } from "@/components/chips";
import { ListRowDetails } from "@/components/records/list-row-details";
import listStyles from "@/components/records/list-columns.module.css";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PROJECT_COLUMNS, type ProjectColumnId } from "@/lib/project-columns";
import type { ProjectListItem } from "@/lib/queries/projects";
import { cn } from "@/lib/utils";
import { formatDate, isOverdue } from "@/lib/utils/format";
import { projectTypeLabels } from "@/lib/validations/project";
import styles from "./projects-table.module.css";

function ProjectProgress({
  done,
  total,
}: {
  done: number;
  total: number;
}) {
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Progress value={percent} aria-label="Progresso do projeto" className="min-w-0 flex-1" />
      <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
        {percent}%
      </span>
    </div>
  );
}

/** Item da tabela: empresa opcional (o portal não exibe a coluna). */
type ProjectsTableItem = Omit<ProjectListItem, "companyId" | "companyName"> & {
  companyId?: string;
  companyName?: string;
};

function ProjectColumnValue({
  id,
  project,
}: {
  id: ProjectColumnId;
  project: ProjectsTableItem;
}) {
  switch (id) {
    case "empresa":
      return project.companyId ? (
        <Link
          href={`/admin/clientes/${project.companyId}`}
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          {project.companyName}
        </Link>
      ) : (project.companyName ?? "—");
    case "tipo":
      return projectTypeLabels[project.type];
    case "status":
      return project.status ? (
        <StatusColorChip name={project.status.name} color={project.status.color} />
      ) : "—";
    case "prioridade":
      return <PriorityChip priority={project.priority} />;
    case "responsavel":
      return project.ownerName ?? "—";
    case "prazo":
      return (
        <span className={cn(
          "whitespace-nowrap",
          !project.completedAt && isOverdue(project.dueDate) && "font-medium text-red-700 dark:text-red-300",
        )}>
          {formatDate(project.dueDate)}
        </span>
      );
    case "progresso":
      return <ProjectProgress done={project.doneTasks} total={project.totalTasks} />;
  }
}

/** Tabela de projetos usada na lista global, na ficha da empresa e no portal. */
export function ProjectsTable({
  items,
  showCompany = true,
  hrefBase = "/admin/projetos",
  visibleColumns,
  compact = false,
}: {
  items: ProjectsTableItem[];
  showCompany?: boolean;
  hrefBase?: string;
  visibleColumns?: readonly ProjectColumnId[];
  compact?: boolean;
}) {
  const columns = PROJECT_COLUMNS.filter(({ id }) =>
    (showCompany || id !== "empresa") && (!visibleColumns || visibleColumns.includes(id)),
  );

  const isPrimary = (id: ProjectColumnId) => id === "status" || id === "prazo";
  const secondary = compact ? columns.filter(({ id }) => !isPrimary(id)) : [];
  return (
    <Table responsive className={cn(styles.projectTable, listStyles.table, compact && listStyles.compact)}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="pl-4">Projeto</TableHead>
          {columns.map(({ id, label }) => (
            <TableHead key={id} className="last:pr-4">{label}</TableHead>
          ))}
          {compact && <TableHead className="w-12"><span className="sr-only">Ações</span></TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((project) => (
          <TableRow key={project.id}>
            <TableCell className="pl-4">
              <Link
                href={`${hrefBase}/${project.id}`}
                className="font-medium text-foreground transition-colors hover:text-primary"
              >
                {project.name}
              </Link>
            </TableCell>
            {columns.map(({ id, label }) => (
              <TableCell key={id} label={label} data-project-column={id} data-secondary-field={compact && !isPrimary(id) ? "" : undefined} className="text-muted-foreground last:pr-4">
                <ProjectColumnValue id={id} project={project} />
              </TableCell>
            ))}
            {compact && <TableCell data-row-menu="" label="Ações">
              <Button variant="ghost" size="icon-sm" aria-label={`Abrir ${project.name}`} render={<Link href={`${hrefBase}/${project.id}`} />}>
                <ArrowUpRight />
              </Button>
            </TableCell>}
            <ListRowDetails details={secondary.map(({ id, label }) => ({
              label, value: <ProjectColumnValue id={id} project={project} />,
            }))} />
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
