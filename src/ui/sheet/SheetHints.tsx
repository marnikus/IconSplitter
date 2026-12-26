// SheetHints.tsx — the foot of the grids of SVG to upload and Upload: what is seen, and how to move.
export default function SheetHints({ look }: { look: string }) {
  return (
    <>
      <span>{look}</span>
      <span>point at an icon for its tools · double-click or <kbd>Enter</kbd> opens its row · <kbd>←↑→↓</kbd> walk · <kbd>E/Q</kbd> tick · <kbd>Ctrl</kbd> + wheel zoom · middle button moves the sheet</span>
    </>
  );
}
