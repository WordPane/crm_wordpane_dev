import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { MeetingList } from "@/components/meetings/meeting-list";
import { PageHeader } from "@/components/page-header";
import { assertModulePage } from "@/lib/access/module-guard";
import { requireUser } from "@/lib/access/permissions";
import { linkedAccount } from "@/lib/meetings/google-account";
import { listDealCompanyOptions } from "@/lib/queries/deals";
import { getMeeting } from "@/lib/queries/meetings";
import { listTeamSelectOptions } from "@/lib/queries/team";

export const metadata = { title: "Reunião" };

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  assertModulePage(user, "agenda");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const meeting = await getMeeting(user, id);
  if (!meeting) notFound();
  const [owners, companies, account] = await Promise.all([listTeamSelectOptions(user), listDealCompanyOptions(user), linkedAccount(user.id)]);
  return <div className="mx-auto max-w-3xl space-y-5">
    <Link href="/admin/agenda" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="size-4" /> Voltar à Agenda</Link>
    <PageHeader title="Reunião" description={[meeting.companyName, meeting.ownerName, meeting.guestEmail].filter(Boolean).join(" · ")} />
    <MeetingList meetings={[meeting]} showCreate={false} currentUserId={user.id} owners={owners} companies={companies} googleConnected={!!account} superAdmin={user.role === "super_admin"} />
    {meeting.notes && <div><h2 className="font-medium">Pauta e observações</h2><p className="whitespace-pre-wrap text-sm text-muted-foreground">{meeting.notes}</p></div>}
  </div>;
}
