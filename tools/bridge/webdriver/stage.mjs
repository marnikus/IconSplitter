// stage.mjs — the size of the page a robot looks at. The page is made as high as a robot
// needs it, so that one picture shows all of it and nothing has to be scrolled; for the
// person it goes back to the size of the window.
// It is set once and grows only when asked: many a page is always higher than its window,
// however high that is made (Shutterstock's: the list fills the window, the footer hangs
// below), and the robot that followed it never came to its work (user, 2026-12-23).

/** The size of the window all this was measured on: a hundred files beside a long form fit in one picture. */
const WIDE = 2500;
const HIGH = 2000;
const HIGHEST = 6400;
/**
 * The page is drawn this much sharper, for the recognizer, and shown as much larger all the time. A browser that has to
 * enlarge it for a picture only does so for that moment, and a visible window then flickers with every picture.
 */
const SHARP = 2;

export function createStage(connection, sessionId) {
  let high = null;
  let zoom = 1;
  const measure = () => connection.send("Page.getLayoutMetrics", {}, sessionId);
  const set = async (page, view) => {
    high = Math.round(Math.min(HIGHEST, Math.max(HIGH, page.height + 40)));
    await connection.send("Emulation.setDeviceMetricsOverride", { width: Math.max(WIDE, Math.round(view.clientWidth)), height: high, deviceScaleFactor: SHARP, scale: zoom, mobile: false }, sessionId);
    return true;
  };
  return {
    /**
     * The robot's size. True when the page was given another one: the last picture is of no use then.
     * `display` = how much Windows enlarges everything on this display already.
     */
    async fit(display = 1) {
      if (high !== null) return false;
      const { cssContentSize: page, cssVisualViewport: view } = await measure();
      zoom = SHARP / display;
      // A footer below a page that fills its window is not worth another size.
      return set(page.height > HIGH ? page : { height: 0 }, view);
    },
    /** Something is missing on the picture: the page as high as it is now. */
    async grow() {
      if (high === null || high >= HIGHEST) return false;
      const { cssContentSize: page, cssVisualViewport: view } = await measure();
      return page.height > high ? set(page, view) : false;
    },
    /** How much larger than its own points the page is shown: a mouse goes by what is shown. */
    zoom: () => zoom,
    async normal() {
      if (high === null) return false;
      high = null;
      zoom = 1;
      await connection.send("Emulation.clearDeviceMetricsOverride", {}, sessionId);
      return true;
    },
  };
}
