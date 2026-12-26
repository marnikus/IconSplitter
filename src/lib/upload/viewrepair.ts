// A drawing that sticks out of its own frame by a hair is taken in whole; more than that is never revealed.
import type { Bounds } from "./geom/bounds";
import { containsBounds, measureViewportBounds, type ViewportBounds } from "./viewportbounds";

/** The share of the frame's smaller side a line end or a shape may stick out and still count as an accident. */
const SMALL = 0.02;

/** The original frame plus a small overshoot (a line end, or since 2026-12-26 a shape too); the source is untouched. */
export function repairSmallOverflow(root: Element, frame: Bounds | null, measured?: ViewportBounds): Bounds | null {
  if (frame === null) return null;
  const { painted, unsupported } = measured ?? measureViewportBounds(root, frame);
  // Large excursions can be deliberate clipping, even when the centreline is inside.
  if (unsupported.length > 0 || !painted || !containsBounds(painted, frame, Math.min(frame.width, frame.height) * SMALL)) return frame;
  const minX = Math.min(frame.minX, painted.minX);
  const minY = Math.min(frame.minY, painted.minY);
  return { minX, minY, width: Math.max(frame.minX + frame.width, painted.minX + painted.width) - minX,
    height: Math.max(frame.minY + frame.height, painted.minY + painted.height) - minY };
}

/** Where the drawing sticks out and how far, for the user: "left 10 %, right 40 %". */
export function outsideText(painted: Bounds, frame: Bounds): string {
  const sides: [string, number, number][] = [
    ["left", frame.minX - painted.minX, frame.width],
    ["right", painted.minX + painted.width - frame.minX - frame.width, frame.width],
    ["top", frame.minY - painted.minY, frame.height],
    ["bottom", painted.minY + painted.height - frame.minY - frame.height, frame.height],
  ];
  return sides.filter(([, out]) => out > 0.002).map(([side, out, size]) => `${side} ${shareText(100 * out / size)} %`).join(", ");
}

const shareText = (share: number): string => (share >= 1 ? String(Math.round(share)) : String(Math.max(0.1, Math.round(share * 10) / 10)));
