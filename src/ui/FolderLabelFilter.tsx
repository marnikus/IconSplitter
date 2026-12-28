// FolderLabelFilter.tsx — the Folder filter on 🗄 Database, the same one in every tab (lib/folderlabel). `labels`: the
// folder label of every listed icon. Not there when all icons are from one folder.
import { useMemo } from "react";
import { folderChoices, listedPicks } from "../lib/folderlabel";
import type { Multi } from "../lib/multifilter";
import MultiSelect from "./MultiSelect";

export default function FolderLabelFilter({ testid, label = "Folder", labels, value, onChange }: {
  testid: string; label?: string; labels: readonly (string | undefined)[]; value: Multi<string> | undefined; onChange: (next: Multi<string>) => void;
}) {
  const options = useMemo(() => folderChoices(labels), [labels]);
  if (options.length === 0) return null;
  return <MultiSelect label={label} testid={testid} value={listedPicks(value, labels)} options={[["all", "All folders"], ...options]} onChange={onChange} />;
}
