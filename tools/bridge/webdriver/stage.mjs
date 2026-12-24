// stage.mjs — the size of the page a robot looks at. A window in which everything fits stays
// as it is: the normal page, with all its buttons, that the person can watch and use (user,
// 2026-12-24: "it zoom in a lot and no other controls here?"). A small window is made as large
// as the screen. Only what fits on no screen, a long list, is laid out higher than the window
// while the robot works, never enlarged; a question gives the person the window's size again.
// It grows only when asked: many a page is always higher than its window, however high that is
// made (Shutterstock's: the list fills the window, the footer hangs below).

/** What the list, the form and its buttons need side by side. */
const WIDE = 1800;
const ROOM = 1150;
/** A form with many keywords fits in this. */
const HIGH = 2000;
const HIGHEST = 6400;

export function createStage(connection, sessionId) {
  let high = null;
  let enlarged = false;
  const measure = () => connection.send("Page.getLayoutMetrics", {}, sessionId);
  const set = async (view, height) => {
    high = Math.round(height);
    await connection.send("Emulation.setDeviceMetricsOverride", { width: Math.round(Math.max(WIDE, view.clientWidth)), height: high, deviceScaleFactor: 0, mobile: false }, sessionId);
    return true;
  };
  const enlarge = async () => {
    enlarged = true;
    const { windowId } = await connection.send("Browser.getWindowForTarget", {}, sessionId);
    await connection.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "maximized" } }, sessionId);
    return true;
  };
  return {
    /** Makes sure there is room for the page. True when it was given another size: the last picture is of no use then. */
    async fit() {
      if (high !== null) return false;
      const { cssVisualViewport: view } = await measure();
      if (view.clientWidth >= WIDE && view.clientHeight >= ROOM) return false;
      return enlarged ? set(view, Math.max(ROOM, view.clientHeight)) : enlarge();
    },
    /** Something is missing on the picture: the page as high as it is now. */
    async grow() {
      const { cssContentSize: page, cssVisualViewport: view } = await measure();
      const height = Math.min(HIGHEST, Math.max(HIGH, page.height + 40));
      return page.height > (high ?? 0) && height > view.clientHeight ? set(view, height) : false;
    },
    async normal() {
      if (high === null) return false;
      high = null;
      await connection.send("Emulation.clearDeviceMetricsOverride", {}, sessionId);
      return true;
    },
  };
}
