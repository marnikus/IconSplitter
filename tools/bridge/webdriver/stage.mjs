// stage.mjs — the size of the page a robot looks at. A long page is made as high as it is,
// so that one picture shows all of it and nothing has to be scrolled; for the person it
// goes back to the size of the window.

/** The size of the window all this was measured on: a hundred files beside a long form fit in one picture. */
const WIDE = 2500;
const HIGH = 2000;
const HIGHEST = 6400;
/** A page that only follows its own window's height is not chased. */
const SLACK = 150;

export function createStage(connection, sessionId) {
  let high = null;
  return {
    /** True when the page was given another size: the last picture is of no use then. */
    async fit() {
      const { cssContentSize: page, cssVisualViewport: view } = await connection.send("Page.getLayoutMetrics", {}, sessionId);
      const wanted = Math.round(Math.min(HIGHEST, Math.max(HIGH, page.height + 40)));
      if (high !== null && wanted <= high + SLACK) return false;
      high = wanted;
      const width = Math.max(WIDE, Math.round(view.clientWidth));
      await connection.send("Emulation.setDeviceMetricsOverride", { width, height: wanted, deviceScaleFactor: 0, mobile: false }, sessionId);
      return true;
    },
    async normal() {
      if (high === null) return false;
      high = null;
      await connection.send("Emulation.clearDeviceMetricsOverride", {}, sessionId);
      return true;
    },
  };
}
