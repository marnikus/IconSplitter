import type { Picture } from "../webdriver/eyes.mjs";
import type { Point } from "../webdriver/hands.mjs";
import type { SeenLine, SeenWord } from "../webdriver/ocr.mjs";
import type { SeenFace } from "./cards.mjs";
import type { AskedDialog } from "./flow.mjs";
export interface SeenCard extends SeenFace { place: Point; corner: Point }
export type Field = "save" | "submit" | "description" | "category1" | "imageType" | "keywords" | "commercial";
export interface SeenForm {
  title: string; description: string; category: string; imageType: string; commercial: boolean; keywords: string[]; typed: string;
  canSubmit: boolean; count: number | null; places: Partial<Record<Field, Point | null>>; left: number;
}
export interface SeenPage {
  onTab: boolean; top: number; menu: boolean; cut: number | null; pieces: SeenWord[]; dialog: AskedDialog | null; images: number | null; /** Files in review. */ pending: number | null; of: number; next: Point | null; /** Its button "Select page". */ selectPage: Point | null;
  cards: SeenCard[]; form: SeenForm | null;
}
export const SEVERAL: string;
export function piecesOf(lines: SeenLine[]): SeenWord[];
export function seePage(pic: Picture): SeenPage;
