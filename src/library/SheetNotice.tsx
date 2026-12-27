// SheetNotice.tsx — said once at the top of the page, whatever tab is open: which sheets lost an icon, or left with it
// (2026-12-28, iconleaves.ts). It goes by itself, and at once when an icon comes (back) into the database: then it is no
// longer true.
import { useEffect, useState } from "react";
import RebuildToast from "../ui/rebuildwatch";
import { onLibraryChanged } from "./approvalsync";
import { leaveWords, type LeaveWords } from "./iconleaves";

const KEEP_MS = 15_000;

export default function SheetNotice() {
  const [words, setWords] = useState<LeaveWords | null>(null);
  useEffect(() => onLibraryChanged((news) => setWords(news === "all" || news.sheets === undefined ? null : leaveWords(news.sheets, news.removed.length))), []);
  useEffect(() => {
    if (words === null) return undefined;
    const timer = setTimeout(() => setWords(null), KEEP_MS);
    return () => clearTimeout(timer);
  }, [words]);
  const close = () => setWords(null);
  return <RebuildToast ids="sheet-notice" notice={words === null ? null : { ...words, action: null }} onDismiss={close} onAction={close} />;
}
