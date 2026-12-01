"use client";

import { TagPicker } from "@/components/tags/tag-picker";
import type { TagItem } from "@/lib/queries/tags";
import { setCompanyTags } from "@/server/actions/tags";

export function CompanyTagPicker({
  companyId,
  value,
  allTags,
}: {
  companyId: string;
  value: TagItem[];
  allTags: TagItem[];
}) {
  return (
    <TagPicker
      value={value}
      allTags={allTags}
      onSave={(ids) => setCompanyTags(companyId, ids)}
    />
  );
}
