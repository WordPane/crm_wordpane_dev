import { CalendarClock, PhoneCall, Target } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { SalesTodayItem } from "@/lib/queries/meetings";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/utils/format";

/** Reuniões e retornos do dia do usuário logado. */
export function SalesToday({ items }: { items: SalesTodayItem[] }) {
  const overdue = items.filter((i) => i.overdue).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Seu dia de vendas</CardTitle>
        <CardDescription>
          {items.length === 0
            ? "Nenhuma reunião ou retorno para hoje."
            : `${items.length} ${items.length === 1 ? "compromisso" : "compromissos"}${
                overdue ? ` · ${overdue} atrasado${overdue > 1 ? "s" : ""}` : ""
              }`}
        </CardDescription>
        <CardAction>
          <Button size="sm" variant="outline" render={<Link href="/admin/vendas" />}>
            <Target />
            Funil
          </Button>
        </CardAction>
      </CardHeader>
      {items.length > 0 && (
        <CardContent>
          <ul className="divide-y divide-border/60">
            {items.map((item) => {
              const Icon = item.kind === "meeting" ? CalendarClock : PhoneCall;
              return (
                <li key={`${item.kind}-${item.id}`}>
                  <Link
                    href={item.href}
                    className="flex items-center gap-3 py-2.5 transition-opacity hover:opacity-80"
                  >
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-lg ring-1",
                        item.overdue
                          ? "bg-[rgba(255,107,107,0.1)] text-[#ff6b6b] ring-[rgba(255,107,107,0.3)]"
                          : "bg-primary/10 text-primary ring-primary/25",
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {item.title}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {item.subtitle}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 text-xs tabular-nums text-muted-foreground",
                        item.overdue && "font-medium text-[#ff6b6b]",
                      )}
                    >
                      {formatDateTime(item.at)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}
