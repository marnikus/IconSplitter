// painted.ts — a picture of Shutterstock's page for the tests of the recognition: words
// where Windows read them on the user's own screenshots (2026-12-23), and the colours
// measured there. Nothing private is in it (earnings, catalogue and real file names left out).

import type { Picture } from "../../../tools/bridge/webdriver/eyes.mjs";
import type { SeenLine } from "../../../tools/bridge/webdriver/ocr.mjs";
import type { Rgb } from "../../../tools/bridge/webdriver/png.mjs";

export type Rect = [x: number, y: number, w: number, h: number, colour: Rgb];
export type Text = [x: number, y: number, w: number, h: number, text: string];

export const BLUE: Rgb = [0, 112, 240], ORANGE: Rgb = [255, 176, 0], GREEN: Rgb = [38, 189, 126], RED: Rgb = [252, 52, 65], GREY: Rgb = [245, 245, 245], LINE: Rgb = [142, 142, 142];

/** A line of the recognizer: its words lie side by side, as wide as their letters. */
export function lineAt([x, y, w, h, text]: Text): SeenLine {
  const each = w / text.length;
  let at = 0;
  const words = text.split(" ").map((word) => {
    const seen = { text: word, x: x + at * each, y, w: word.length * each, h };
    at += word.length + 1;
    return seen;
  });
  return { text, x, y, w, h, words };
}

export function painted(rects: Rect[], texts: Text[], [width, height] = [2530, 1258]): Picture {
  const upper = [...rects].reverse();
  const at = (x: number, y: number): Rgb => upper.find(([l, t, w, h]) => x >= l && x < l + w && y >= t && y < t + h)?.[4] ?? [255, 255, 255];
  return { width, height, lines: texts.map(lineAt), at };
}

/** The frame of the page: menu, tabs, counts, pages, and the two things that are never pressed. */
export const FRAME = (images: number, of = 1, pending = "O"): Text[] => [
  [13, 104, 29, 8, "Home"], [6, 220, 42, 9, "Portfolio"], [8, 279, 39, 10, "Insights"], [2317, 96, 153, 15, "Select Ready to Submit"], [2487, 96, 41, 12, "Delete"],
  [96, 149, 106, 14, `Not submitted (${images})`], [235, 149, 66, 14, `Pending (${pending})`], [110, 206, 62, 14, `Images (${images})`], [219, 206, 58, 13, "Videos (O)"], [1677, 206, 20, 10, `of ${of}`],
];

/** The dark bar over the tabs while files are ticked: places and colour of the user's screenshot (2026-12-24). */
export const bar = (picked: number, of: number, button = "Select page"): { rects: Rect[]; texts: Text[] } => ({
  rects: [[63, 51, 2467, 80, [40, 44, 56]]], texts: [[278, 85, 138, 12, `${picked} selected out of ${of}`], [514, 85, 69, 13, button], [2320, 96, 40, 11, "Submit"]],
});

/** One file of the list, as on the screenshots: its texts begin at `x`, its name stands at `y`. */
export function card(x: number, y: number, name: string, { picked = false, attention = true, shade = 90 } = {}): { rects: Rect[]; texts: Text[] } {
  const edge = picked ? BLUE : GREY;
  return {
    rects: [
      [x - 10, y - 171, 2, 218, edge], [x + 300, y - 171, 2, 218, edge], [x - 10, y - 171, 312, 2, edge], [x - 10, y + 45, 312, 2, edge],
      [x + 40 + (shade % 90), y - 120, 90, 60, [shade, shade, shade]], ...(picked ? [[x, y - 161, 42, 42, BLUE] as Rect] : []),
      [x + 2, y + 3, 1, 9, [200, 120, 60]], [x + 4, y + 9, 3, 1, [60, 120, 200]], // letters have coloured edges
      [x, y + 18, attention ? 86 : 87, 20, attention ? ORANGE : GREEN],
    ],
    texts: [[x + 1, y, 189, 15, name], ...(attention ? [[x + 4, y + 23, 145, 10, "Needs attention Illustration"] as Text] : [[x + 5, y + 23, 79, 11, "Ready to submit"] as Text, [x + 96, y + 23, 51, 10, "Illustration"] as Text])],
  };
}

export interface PaintedForm { title: Text[]; description?: string; category?: string; keywords?: Text[]; counter: string; commercial?: boolean; red?: boolean; /** The labels of the form for several files. */ several?: boolean }

/** The form right of the list: a label is small above a value, and larger in an empty field. */
export function form({ title, description = "", category = "", keywords = [], counter, commercial = true, red = true, several = false }: PaintedForm): { rects: Rect[]; texts: Text[] } {
  const field = (y: number, label: string, value: string): Text[] => (value === "" ? [[1739, y + 15, label.length * 7, 15, label]] : [[1739, y, label.length * 5, 11, label], [1739, y + 25, value.length * 7, 15, value]]);
  return {
    rects: [
      [1722, 180, 808, 1078, GREY], ...[349, 433, 490, 557, 910].map((y): Rect => [1738, y, 782, 1, LINE]),
      [1738, 968, 385, 44, commercial ? BLUE : [204, 204, 204]], [1740, 970, 381, 40, [255, 255, 255]], ...(commercial ? [[1905, 984, 70, 9, BLUE] as Rect] : []),
      [1722, 1192, 808, 66, [255, 255, 255]], [2134, 1213, 381, 40, red ? RED : [220, 220, 220]],
    ],
    texts: [
      ...title, ...field(302, several ? "Multiple descriptions" : "Description", description), [1739, 357, 104, 11, "Minimum 5 words"], [2473, 359, 47, 10, "101/1024"],
      ...field(385, several && category === "" ? "Multiple categories" : "Category 1", category), [1739, 466, 139, 15, several ? "Multiple categories" : "Category 2 (optional)"], [1739, 526, 64, 14, "Keywords"], [1739, 570, 165, 14, "Minimum 7 unique keywords"],
      [2434, 570, 86, 13, counter], ...keywords, [1739, 654, 155, 15, "Keyword suggestions"], [2470, 654, 40, 13, "Add all"], [1748, 705, 157, 12, "arrow + business +"],
      [1739, 862, 63, 10, "Image type*"], [1740, 887, 69, 13, "Illustration"], [1741, 944, 62, 14, "Usage O"], [1885, 984, 91, 11, commercial ? "V Commercial" : "Commercial"], [2305, 984, 46, 11, "Editorial"],
      [1921, 1227, 29, 11, "Save"], [2304, 1227, 44, 10, "Submit"],
    ],
  };
}

/** Everything on one picture. */
export const page = (parts: Array<{ rects: Rect[]; texts: Text[] }>, images: number, of = 1): Picture =>
  painted(parts.flatMap((p) => p.rects), [...FRAME(images, of), ...parts.flatMap((p) => p.texts)]);
