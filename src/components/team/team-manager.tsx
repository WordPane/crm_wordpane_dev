"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  Trash2,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch, type Resolver } from "react-hook-form";
import { toast } from "sonner";

import { RoleChip, UserStatusChip } from "@/components/chips";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { TeamAccessFields } from "@/components/team/team-access-fields";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { CompanySelectItem, TeamUserItem } from "@/lib/queries/team";
import { teamModuleIds } from "@/lib/access/team-modules";
import {
  teamMemberCreateSchema,
  teamMemberUpdateSchema,
  type TeamAccessValues,
  type TeamMemberUpdateValues,
} from "@/lib/validations/user";
import {
  createTeamMember,
  deleteTeamMember,
  updateTeamMember,
} from "@/server/actions/team";

export function TeamManager({
  members,
  companies,
  currentUserId,
}: {
  members: TeamUserItem[];
  companies: CompanySelectItem[];
  currentUserId: string;
}) {
  const [memberDialogOpen, setMemberDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TeamUserItem | null>(null);
  const [deleting, setDeleting] = useState<TeamUserItem | null>(null);
  const router = useRouter();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Membros da equipe</CardTitle>
        <CardDescription>
          {members.length} {members.length === 1 ? "membro cadastrado" : "membros cadastrados"}
        </CardDescription>
        <CardAction>
          <Button
            size="sm"
            onClick={() => {
              setEditing(null);
              setMemberDialogOpen(true);
            }}
          >
            <Plus />
            Novo membro
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {members.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <Users className="size-10 text-muted-foreground/40" />
            <p className="text-sm font-medium">Nenhum membro na equipe</p>
          </div>
        ) : (
          <Table responsive>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Membro</TableHead>
                <TableHead>Cargo</TableHead>
                <TableHead>Perfil</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Clientes</TableHead>
                <TableHead>Módulos</TableHead>
                <TableHead className="w-10 pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="pl-4">
                    <div className="font-medium">{m.name}</div>
                    <div className="break-all text-xs text-muted-foreground">{m.email}</div>
                  </TableCell>
                  <TableCell label="Cargo" className="text-muted-foreground">
                    {m.position ?? "—"}
                  </TableCell>
                  <TableCell label="Perfil">
                    <RoleChip role={m.role} />
                  </TableCell>
                  <TableCell label="Status">
                    <UserStatusChip status={m.status} />
                  </TableCell>
                  <TableCell label="Clientes" className="text-muted-foreground">{companyAccessLabel(m)}</TableCell>
                  <TableCell label="Módulos" className="text-muted-foreground">
                    {m.role === "super_admin" || !m.allowedModules ? "Todos" : `${m.allowedModules.length} de ${teamModuleIds.length}`}
                  </TableCell>
                  <TableCell label="Ações" className="pr-4">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Ações de ${m.name}`}
                          />
                        }
                      >
                        <MoreHorizontal className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() => {
                            setEditing(m);
                            setMemberDialogOpen(true);
                          }}
                        >
                          <Pencil />
                          Editar
                        </DropdownMenuItem>
                        {m.id !== currentUserId && (
                          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(m)}>
                            <Trash2 /> Excluir membro
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      {memberDialogOpen && (
        <TeamMemberDialog
          key={editing?.id ?? "new"}
          member={editing}
          companies={companies}
          isSelf={editing?.id === currentUserId}
          open={memberDialogOpen}
          onOpenChange={setMemberDialogOpen}
        />
      )}

      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={open => { if (!open) setDeleting(null); }}
          title={`Excluir ${deleting.name} da equipe?`}
          description="O acesso será encerrado e o e-mail ficará disponível para um novo cadastro. Projetos, arquivos, horas e conversas conservarão o histórico deste membro. A exclusão é permanente."
          confirmLabel="Excluir membro"
          onConfirm={async () => {
            const result = await deleteTeamMember(deleting.id);
            return "error" in result ? result.error : null;
          }}
          onSuccess={() => { toast.success("Membro excluído."); router.refresh(); }}
        />
      )}
    </Card>
  );
}

function companyAccessLabel(member: TeamUserItem) {
  if (member.role === "super_admin") return "Todos";
  const n = member.companyIds.length;
  if (member.companyAccessMode === "all") return n ? `Todos, exceto ${n}` : "Todos";
  if (member.companyAccessMode === "legacy") return "Vínculos atuais";
  return n === 1 ? "1 selecionado" : `${n} selecionados`;
}

function TeamMemberDialog({
  member,
  companies,
  isSelf,
  open,
  onOpenChange,
}: {
  member: TeamUserItem | null;
  companies: CompanySelectItem[];
  isSelf: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const isEdit = member !== null;
  const [access, setAccess] = useState<TeamAccessValues>(() => ({
    companyMode: member && member.role === "admin" ? member.companyAccessMode : "selected",
    companyIds: member?.companyIds ?? [],
    allowedModules: member?.allowedModules ? teamModuleIds.filter(id => member.allowedModules?.includes(id)) : null,
  }));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // O formulário usa um tipo único; o resolver muda conforme criação/edição
  // (a action revalida com o schema adequado em cada fluxo).
  const form = useForm<TeamMemberUpdateValues>({
    resolver: zodResolver(
      isEdit ? teamMemberUpdateSchema : teamMemberCreateSchema,
    ) as Resolver<TeamMemberUpdateValues>,
    defaultValues: {
      name: member?.name ?? "",
      email: member?.email ?? "",
      position: member?.position ?? "",
      role: member?.role ?? "admin",
      password: "",
      status: member?.status ?? "active",
    },
  });
  const { errors } = form.formState;
  const role = useWatch({ control: form.control, name: "role" });

  function onSubmit(values: TeamMemberUpdateValues) {
    setError(null);
    startTransition(async () => {
      const result = isEdit
        ? await updateTeamMember(member.id, { ...values, access, expectedUpdatedAt: member.updatedAt.toISOString() })
        : await createTeamMember({ ...values, access });

      if ("error" in result) {
        setError(result.error);
        return;
      }

      toast.success(isEdit ? "Membro atualizado." : "Membro adicionado.");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar membro" : "Novo membro"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Atualize os dados do membro da equipe."
              : "Adicione um membro à equipe interna."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tm-name">Nome *</Label>
              <Input
                id="tm-name"
                placeholder="Nome completo"
                aria-invalid={!!errors.name}
                {...form.register("name")}
              />
              {errors.name && (
                <p className="text-xs text-destructive">{errors.name.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tm-email">E-mail *</Label>
              <Input
                id="tm-email"
                type="email"
                placeholder="pessoa@wordpane.com"
                aria-invalid={!!errors.email}
                {...form.register("email")}
              />
              {errors.email && (
                <p className="text-xs text-destructive">
                  {errors.email.message}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tm-position">Cargo</Label>
              <Input
                id="tm-position"
                placeholder="Ex.: Gerente de projetos"
                {...form.register("position")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tm-role">Perfil *</Label>
              <Controller
                control={form.control}
                name="role"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    disabled={isSelf}
                    onValueChange={(value) => field.onChange(value)}
                  >
                    <SelectTrigger id="tm-role" className="w-full">
                      <SelectValue placeholder="Selecione">
                        {(value: string | null) =>
                          value === "admin"
                            ? "Admin"
                            : value === "super_admin"
                              ? "Super admin"
                              : "Selecione"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="super_admin">Super admin</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tm-password">
                {isEdit ? "Nova senha" : "Senha *"}
              </Label>
              <Input
                id="tm-password"
                type="password"
                placeholder={
                  isEdit ? "Deixe em branco para manter" : "Mín. 6 caracteres"
                }
                autoComplete="new-password"
                aria-invalid={!!errors.password}
                {...form.register("password")}
              />
              {errors.password && (
                <p className="text-xs text-destructive">
                  {errors.password.message}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tm-status">Status</Label>
              <Controller
                control={form.control}
                name="status"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    disabled={isSelf}
                    onValueChange={(value) => field.onChange(value)}
                  >
                    <SelectTrigger id="tm-status" className="w-full">
                      <SelectValue placeholder="Selecione">
                        {(value: string | null) =>
                          value === "active"
                            ? "Ativo"
                            : value === "invited"
                              ? "Convidado"
                              : value === "suspended"
                                ? "Suspenso"
                                : "Selecione"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Ativo</SelectItem>
                      <SelectItem value="invited">Convidado</SelectItem>
                      <SelectItem value="suspended">Suspenso</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="border-t pt-4">
            {role === "admin" ? (
              <TeamAccessFields companies={companies} allowLegacy={member?.role === "admin" && member.companyAccessMode === "legacy"}
                access={access} onChange={setAccess} />
            ) : (
              <p className="text-sm text-muted-foreground">O super administrador tem acesso a todos os clientes, módulos e configurações da equipe.</p>
            )}
          </div>

          {error && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {isEdit ? "Salvar alterações" : "Adicionar membro"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
