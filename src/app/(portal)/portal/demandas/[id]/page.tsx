import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, BookOpen, Paperclip } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  DemandCategoryChip,
  DemandStatusChip,
  PriorityChip,
} from "@/components/chips";
import { DemandRating } from "@/components/support/demand-rating";
import { DemandThread } from "@/components/support/demand-thread";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ForbiddenError, requireUser } from "@/lib/access/permissions";
import { getClientDemand, listDemandMessages } from "@/lib/queries/support";
import { formatDateTime, formatFileSize } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Demanda" };

export default async function PortalDemandDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;

  let detail;
  try {
    detail = await getClientDemand(user, id);
  } catch (error) {
    if (error instanceof ForbiddenError) notFound();
    throw error;
  }
  if (!detail) notFound();
  const { demand, project, task } = detail;
  const messages = await listDemandMessages(demand.id, false);
  const closed = demand.status === "concluida" || demand.status === "recusada";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-3">
        <Link
          href="/portal/demandas"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para demandas
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold">{demand.title}</h1>
          <DemandStatusChip status={demand.status} />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <DemandCategoryChip category={demand.category} />
          <PriorityChip priority={demand.priority} />
          <span>Enviada em {formatDateTime(demand.createdAt)}</span>
          {project && (
            <Link href={`/portal/projetos/${project.id}`} className="font-medium text-primary hover:underline">
              {project.name}
            </Link>
          )}
          {task?.visibleToClient && (
            <Link
              href={`/portal/projetos/${task.projectId}/tarefas/${task.id}`}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Ver tarefa vinculada
              <ArrowRight className="size-3" />
            </Link>
          )}
        </div>
      </div>

      {demand.status === "concluida" && demand.closeWarningAt && (
        <p className="rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-sm">
          Esta demanda está aguardando encerramento automático. Responda na conversa se precisar continuar o atendimento.
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Seu pedido</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm whitespace-pre-wrap text-muted-foreground">{demand.description}</p>
          {detail.attachments.length > 0 && (
            <ul className="space-y-1.5">
              {detail.attachments.map((file) => (
                <li key={file.id}>
                  <a
                    href={`/api/files/${file.id}`}
                    className="inline-flex max-w-full items-center gap-2 text-sm text-primary hover:underline"
                  >
                    <Paperclip className="size-3.5 shrink-0" />
                    <span className="truncate">{file.fileName}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatFileSize(file.fileSize)}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Conversa com a equipe</CardTitle>
          <CardDescription>
            Tire dúvidas, mande detalhes ou responda às perguntas da equipe.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DemandThread
            demandId={demand.id}
            messages={messages}
            viewer="client"
            currentUserId={user.id}
            closed={closed}
            readOnly={demand.status === "encerrada"}
          />
        </CardContent>
      </Card>

      {(demand.status === "concluida" || demand.status === "encerrada") && <DemandRating id={demand.id} rating={demand.satisfaction} />}

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <BookOpen className="size-3.5" />
        <span>
          Dúvida comum? Veja a{" "}
          <Link href="/portal/ajuda" className="font-medium text-primary hover:underline">
            central de ajuda
          </Link>
          .
        </span>
      </p>
    </div>
  );
}
