"use client";

import {
  Mail,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Star,
  Trash2,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { ContactFormDialog } from "@/components/contacts/contact-form-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { whatsappHref } from "@/lib/format";
import type { ContactItem } from "@/lib/queries/contacts";
import { deleteContact } from "@/server/actions/contacts";

/**
 * Lista de contatos com ações rápidas (WhatsApp, ligar, e-mail) e
 * edição. Usada na aba Contatos do cliente e na página geral.
 */
export function ContactsTable({
  contacts,
  companyId,
  companies,
  showCompany = false,
  emptyText = "Nenhum contato cadastrado.",
}: {
  contacts: ContactItem[];
  /** Cliente fixo para novos contatos. */
  companyId?: string;
  /** Clientes para escolher ao criar (página geral). */
  companies?: { id: string; name: string }[];
  showCompany?: boolean;
  emptyText?: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<ContactItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<ContactItem | null>(null);

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus />
          Novo contato
        </Button>
      </div>

      {contacts.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl py-12 text-center">
          <UsersRound className="size-10 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <div className="overflow-x-auto">
            <Table className="min-w-[44rem]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Nome</TableHead>
                  {showCompany && <TableHead>Cliente</TableHead>}
                  <TableHead>Telefone</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead className="text-right">Oportunidades</TableHead>
                  <TableHead className="w-12 pr-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((c) => {
                  const wa = whatsappHref(c.phone);
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="pl-4">
                        <button
                          type="button"
                          onClick={() => setEditing(c)}
                          className="block text-left font-medium hover:text-primary"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            {c.name}
                            {c.isPrimary && (
                              <Star
                                className="size-3.5 fill-amber-400 text-amber-500"
                                aria-label="Contato principal"
                              />
                            )}
                          </span>
                          {c.position && (
                            <span className="block text-xs font-normal text-muted-foreground">
                              {c.position}
                            </span>
                          )}
                        </button>
                      </TableCell>
                      {showCompany && (
                        <TableCell>
                          <Link
                            href={`/admin/clientes/${c.companyId}?tab=contatos`}
                            className="text-muted-foreground hover:text-primary"
                          >
                            {c.companyName}
                          </Link>
                        </TableCell>
                      )}
                      <TableCell className="whitespace-nowrap">
                        {c.phone ? (
                          <span className="inline-flex items-center gap-1">
                            <a
                              href={`tel:${c.phone.replace(/\D/g, "")}`}
                              className="text-muted-foreground hover:text-primary"
                            >
                              {c.phone}
                            </a>
                            {wa && (
                              <a
                                href={wa}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded p-0.5 text-green-700 hover:bg-green-500/10 dark:text-green-300"
                                aria-label={`WhatsApp de ${c.name}`}
                                title="Abrir WhatsApp"
                              >
                                <MessageCircle className="size-3.5" />
                              </a>
                            )}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {c.email ? (
                          <a
                            href={`mailto:${c.email}`}
                            className="break-all text-muted-foreground hover:text-primary"
                          >
                            {c.email}
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground tabular-nums">
                        {c.dealCount}
                      </TableCell>
                      <TableCell className="pr-4">
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Ações de ${c.name}`}
                              />
                            }
                          >
                            <MoreHorizontal />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setEditing(c)}>
                              <Pencil />
                              Editar
                            </DropdownMenuItem>
                            {c.phone && (
                              <DropdownMenuItem
                                render={<a href={`tel:${c.phone.replace(/\D/g, "")}`} />}
                              >
                                <Phone />
                                Ligar
                              </DropdownMenuItem>
                            )}
                            {c.email && (
                              <DropdownMenuItem render={<a href={`mailto:${c.email}`} />}>
                                <Mail />
                                Enviar e-mail
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => setDeleting(c)}
                            >
                              <Trash2 />
                              Excluir
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {(creating || editing) && (
        <ContactFormDialog
          key={editing?.id ?? "new"}
          open
          onOpenChange={(open) => {
            if (!open) {
              setCreating(false);
              setEditing(null);
            }
          }}
          contact={editing}
          companyId={companyId}
          companies={companyId ? undefined : companies}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Excluir contato"
        description={`Excluir "${deleting?.name}"? As oportunidades ligadas a ele continuam com os dados de contato.`}
        onConfirm={async () => {
          if (!deleting) return null;
          const result = await deleteContact(deleting.id);
          if ("error" in result) return result.error;
          toast.success("Contato excluído.");
          router.refresh();
          return null;
        }}
      />
    </div>
  );
}
