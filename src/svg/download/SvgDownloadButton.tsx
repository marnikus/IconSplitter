// SvgDownloadButton.tsx — "⬇ Download (N)" in the Generate SVG pinned bulk bar
// (2026-12-05, user): off with nothing selected; pressed, it reads the checked
// rows' files ONCE and opens the popup (SvgDownloadDialog). Download there
// closes it and saves through the tab's download bar (rundownload).

import { useState } from "react";
import type { DirHandleLike } from "../../lib/fs";
import type { DownloadItem, DownloadKind } from "../../lib/svgdownload";
import { useProcessSlot } from "../../ui/useProcessSlot";
import { downloadSlot } from "./downloadprogress";
import type { DownloadFolder } from "./downloadrows";
import { runDownload } from "./rundownload";
import SvgDownloadDialog from "./SvgDownloadDialog";

export interface SvgDownloadButtonProps {
  count: number;
  /** The checked rows' files, read when the button is pressed. */
  items: () => readonly DownloadItem[];
  root: { current: DirHandleLike | null };
  /** The tab's owner object (its refs): the download bar and its Cancel. */
  owner: object;
}

function titleOf(count: number, running: boolean): string {
  if (running) return "A download is running — wait for it or cancel it on its bar";
  return count === 0 ? "Select the rows to download first" : "Save the selected rows' SVG and AI source image (the versions they show) into a folder";
}

export default function SvgDownloadButton({ count, items, root, owner }: SvgDownloadButtonProps) {
  const [open, setOpen] = useState<readonly DownloadItem[] | null>(null);
  const running = useProcessSlot(downloadSlot(owner))?.status === "running"; // one download at a time: a second would share its bar and Cancel
  const start = (kinds: readonly DownloadKind[], folder: DownloadFolder, where: string) => {
    const picked = open;
    setOpen(null);
    if (picked === null || root.current === null) return;
    void runDownload({ owner, root: root.current, dest: folder.handle, where, items: picked, kinds });
  };
  return (
    <>
      <button type="button" className="svg-btn" data-testid="svg-download" disabled={count === 0 || running}
        title={titleOf(count, running)} onClick={() => setOpen(items())}>⬇ Download ({count})</button>
      {open !== null && <SvgDownloadDialog items={open} root={root.current} onClose={() => setOpen(null)} onStart={start} />}
    </>
  );
}
