"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { deleteKbArticle } from "@/server/actions/support";

export function KbDeleteButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-destructive hover:text-destructive"
        onClick={() => setOpen(true)}
      >
        <Trash2 />
        Excluir
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Excluir artigo"
        description={`Excluir "${title}"? Ele sai do portal na hora. Esta ação não pode ser desfeita.`}
        onConfirm={async () => {
          const result = await deleteKbArticle(id);
          if ("error" in result) return result.error;
          toast.success("Artigo excluído.");
          router.push("/admin/conhecimento");
          return null;
        }}
      />
    </>
  );
}
