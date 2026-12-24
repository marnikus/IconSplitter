// hands.mjs — a mouse and a keyboard for one browser tab: clicks at a place, types into
// what was clicked. The user's own mouse is not touched; the window may be covered.

const CTRL = 2;
const SHIFT = 8;
const KEYS = { Enter: { code: 13, text: "\r" }, Escape: { code: 27 }, Tab: { code: 9 }, Backspace: { code: 8 }, a: { code: 65, name: "KeyA" } };

export function createHands(connection, sessionId) {
  const mouse = (type, { x, y }, extra) => connection.send("Input.dispatchMouseEvent", { type, x, y, ...extra }, sessionId);
  const press = async (key, modifiers = 0) => {
    const { code, name = key, text } = KEYS[key];
    const event = { key, code: name, windowsVirtualKeyCode: code, modifiers };
    await connection.send("Input.dispatchKeyEvent", { type: text === undefined ? "rawKeyDown" : "keyDown", ...event, ...(text === undefined ? {} : { text }) }, sessionId);
    await connection.send("Input.dispatchKeyEvent", { type: "keyUp", ...event }, sessionId);
  };
  return {
    press,
    async click(point, { ctrl = false, shift = false } = {}) {
      const held = { button: "left", clickCount: 1, modifiers: (ctrl ? CTRL : 0) + (shift ? SHIFT : 0) };
      await mouse("mouseMoved", point, { modifiers: held.modifiers });
      await mouse("mousePressed", point, { ...held, buttons: 1 });
      await mouse("mouseReleased", point, held);
    },
    /** Moves the pointer off everything: what lies under it may change its look. */
    away: () => mouse("mouseMoved", { x: 2, y: 2 }, {}),
    /** Scrolls to the top of the page: the wheel turns over the list, left, not over a form with a scroll bar of its own. */
    up: () => mouse("mouseWheel", { x: 400, y: 500 }, { deltaX: 0, deltaY: -20_000 }),
    /** Empties the field that has the focus and types into it. */
    async write(text) {
      await press("a", CTRL);
      await press("Backspace");
      await connection.send("Input.insertText", { text }, sessionId);
    },
  };
}
