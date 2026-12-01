"use client";

import { TagPicker } from "@/components/tags/tag-picker";
import type { TagItem } from "@/lib/queries/tags";
import { setDealTags } from "@/server/actions/tags";

export function DealTagPicker({
  dealId,
  value,
  allTags,
  className,
}: {
  dealId: string;
  value: TagItem[];
  allTags: TagItem[];
  className?: string;
}) {
  return (
    <TagPicker
      value={value}
      allTags={allTags}
      onSave={(ids) => setDealTags(dealId, ids)}
      className={className}
    />
  );
}
