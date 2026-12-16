// previewdemand.ts — which artboard pictures are on screen now (2026-12-16,
// row speed). An artboard picture is drawn only for the first rows and the rows
// near the visible area (ui/LazyPreview); while it is mounted it WANTS its
// artboard here, and the builder reads icon files only for wanted artboards
// (artboardview.ts `previewedArtboards`, useBuilderComputed.ts). Before this,
// listing 750 artboards read all their 3 000 icon files and composed 750
// pictures before the first one showed.
// One snapshot per burst: many rows mounting in one commit wake the builder once.

const counts = new Map<string, number>();
const listeners = new Set<() => void>();
let snapshot: ReadonlySet<string> = new Set();
let queued = false;

function publish(): void {
  queued = false;
  snapshot = new Set(counts.keys());
  for (const listener of [...listeners]) listener();
}

function changed(): void {
  if (queued) return;
  queued = true;
  queueMicrotask(publish);
}

/** A mounted picture of this artboard; the returned function is its unmount. */
export function wantPreview(artboardId: string): () => void {
  const had = counts.get(artboardId) ?? 0;
  counts.set(artboardId, had + 1);
  if (had === 0) changed();
  return () => {
    const left = (counts.get(artboardId) ?? 1) - 1;
    if (left > 0) { counts.set(artboardId, left); return; }
    counts.delete(artboardId);
    changed();
  };
}

/** For React's external-store hook: the artboards with a mounted picture. */
export const previewDemand = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  wanted: (): ReadonlySet<string> => snapshot,
};
