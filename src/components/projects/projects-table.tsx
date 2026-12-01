import Link from "next/link";

import { PriorityChip, StatusColorChip } from "@/components/chips";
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
import { formatDate, isOverdue } from "@/lib/utils/format";
import { projectTypeLabels } from "@/lib/validations/project";

function ProjectProgress({
  done,
  total,
}: {
  done: number;
  total: number;
}) {
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex min-w-20 max-w-36 items-center gap-2">
      <Progress value={percent} aria-label="Progresso do projeto" className="min-w-0 flex-1" />
      <span className="text-xs text-muted-foreground tabular-nums">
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

const columnWidths: Record<ProjectColumnId, string> = {
  empresa: "w-1/5",
  tipo: "w-[10%]",
  status: "w-40",
  prioridade: "w-24",
  responsavel: "w-[10%]",
  prazo: "w-26",
  progresso: "w-28",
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
        <span className={!project.completedAt && isOverdue(project.dueDate)
          ? "font-medium text-red-700 dark:text-red-300"
          : undefined}
        >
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
}: {
  items: ProjectsTableItem[];
  showCompany?: boolean;
  hrefBase?: string;
  visibleColumns?: readonly ProjectColumnId[];
}) {
  const columns = PROJECT_COLUMNS.filter(({ id }) =>
    (showCompany || id !== "empresa") && (!visibleColumns || visibleColumns.includes(id)),
  );

  return (
    <Table responsive className="table-fixed">
      <colgroup>
        <col />
        {columns.map(({ id }) => <col key={id} className={columnWidths[id]} />)}
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="pl-4">Projeto</TableHead>
          {columns.map(({ id, label }) => (
            <TableHead key={id} className="last:pr-4">{label}</TableHead>
          ))}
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
              <TableCell key={id} label={label} className="text-muted-foreground last:pr-4">
                <ProjectColumnValue id={id} project={project} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
