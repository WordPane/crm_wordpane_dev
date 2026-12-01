import Link from "next/link";
import type { MouseEventHandler, ReactNode } from "react";

/** O nome continua identificando o registro quando o usuário não pode abrir a ficha. */
export function RelatedRecordLink({ enabled, href, className, onClick, children }: {
  enabled: boolean;
  href: string;
  className?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  return enabled ? (
    <Link href={href} className={className} onClick={onClick}>{children}</Link>
  ) : (
    <span className="inline-flex items-center gap-1.5">{children}</span>
  );
}
