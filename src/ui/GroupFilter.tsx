// GroupFilter.tsx — the Group filter on 🗄 Database, the same one in every tab (2026-12-30,
// docs/current/sor/library-db-groups.md; replaces the Folder filter there). Values are group ids; Invert as everywhere
// (ui/MultiSelect); the pick of a group that was removed is dropped. Beside it "⚙ Groups" makes, renames and removes groups. Handles: `<testid>`, `<testid>-manage`.
import { useEffect, useState } from "react";
import { groupOptions, listedGroupPicks } from "../lib/library/groups";
import { pickedOf, type Multi } from "../lib/multifilter";
import { useGroups } from "../library/groupstore";
import GroupsDialog from "./GroupsDialog";
import MultiSelect from "./MultiSelect";

export function GroupsButton({ testid }: { testid: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="svg-btn" data-testid={testid} title="Make, rename or remove groups" onClick={() => setOpen(true)}>⚙ Groups</button>
    {open && <GroupsDialog onClose={() => setOpen(false)} />}
  </>;
}

export default function GroupFilter({ testid, label = "Group", value, onChange, onGone = onChange }: {
  testid: string; label?: string; value: Multi<string> | undefined; onChange: (next: Multi<string>) => void;
  /** The pick without a group that was removed, when that must do less than the user's own pick. */
  onGone?: (next: Multi<string>) => void;
}) {
  const groups = useGroups(), shown = listedGroupPicks(value, groups), stale = groups.length > 0 && pickedOf(shown, "all").length !== pickedOf(value, "all").length;
  useEffect(() => { if (stale) onGone(shown); }, [stale, shown, onGone]); // a group that was removed is no pick any more
  return <>
    <MultiSelect label={label} testid={testid} value={shown} options={groupOptions(groups)} onChange={onChange} />
    <GroupsButton testid={`${testid}-manage`} />
  </>;
}
