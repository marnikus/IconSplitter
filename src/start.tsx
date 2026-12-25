// start.tsx — the app itself, loaded by main.tsx once its saved state is there:
// many stores read theirs the moment they are loaded.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { joinLibraryStores } from "./library/docsync";
import { startPageMeter } from "./perf/pagemeter";
import { bootStores } from "./state/boot";
import Workbench from "./ui/Workbench";

export function startApp(root: HTMLElement): void {
  joinLibraryStores(); // upload records of this browser and of the database become one
  bootStores(); // restore the last session before anything renders
  createRoot(root).render(
    <StrictMode>
      <Workbench />
    </StrictMode>,
  );
  startPageMeter(); // after the first picture: it reports only every 10 s (docs/current/sor/performance.md)
}
