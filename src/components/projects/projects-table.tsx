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

/** Tabela de projetos — usada na lista global, na aba da empresa e no portal do cliente. */
export function ProjectsTable({
  items,
  showCompany = true,
  hrefBase = "/admin/projetos",
}: {
  items: ProjectsTableItem[];
  showCompany?: boolean;
  hrefBase?: string;
}) {
  return (
    <Table responsive className="table-fixed">
      <colgroup>
        <col />
        {showCompany && <col className="w-1/5" />}
        <col className="w-[10%]" />
        <col className="w-40" />
        <col className="w-24" />
        <col className="w-[10%]" />
        <col className="w-26" />
        <col className="w-28" />
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="pl-4">Projeto</TableHead>
          {showCompany && <TableHead>Empresa</TableHead>}
          <TableHead>Tipo</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Prioridade</TableHead>
          <TableHead>Responsável</TableHead>
          <TableHead>Prazo</TableHead>
          <TableHead className="pr-4">Progresso</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((p) => {
          const overdue = !p.completedAt && isOverdue(p.dueDate);
          return (
            <TableRow key={p.id}>
              <TableCell className="pl-4">
                <Link
                  href={`${hrefBase}/${p.id}`}
                  className="font-medium text-foreground transition-colors hover:text-primary"
                >
                  {p.name}
                </Link>
              </TableCell>
              {showCompany && (
                <TableCell label="Empresa">
                  <Link
                    href={`/admin/clientes/${p.companyId}`}
                    className="text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {p.companyName}
                  </Link>
                </TableCell>
              )}
              <TableCell label="Tipo" className="text-muted-foreground">
                {projectTypeLabels[p.type]}
              </TableCell>
              <TableCell label="Status">
                {p.status ? (
                  <StatusColorChip name={p.status.name} color={p.status.color} />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell label="Prioridade">
                <PriorityChip priority={p.priority} />
              </TableCell>
              <TableCell label="Responsável" className="text-muted-foreground">
                {p.ownerName ?? "—"}
              </TableCell>
              <TableCell
                label="Prazo"
                className={overdue ? "font-medium text-red-700 dark:text-red-300" : "text-muted-foreground"}
              >
                {formatDate(p.dueDate)}
              </TableCell>
              <TableCell label="Progresso" className="pr-4">
                <ProjectProgress done={p.doneTasks} total={p.totalTasks} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
