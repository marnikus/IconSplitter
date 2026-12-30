import type { CreativeForm, CreativeProduct } from "../../../tools/bridge/creativeweb/flow.mjs";
export interface CreativeFlags {
  /** So many loads show a sign-in page. */ signedOutLoads?: number; /** The editor does not take a paste. */ noPaste?: boolean;
  /** No more tags than this go in. */ maxTags?: number; /** The open list shows every tag at once. */ listsAll?: boolean;
  refuseFile?: "gallery" | "sale"; refuseSave?: string; refusePublish?: string; /** Its refusal to publish is a small note over the page. */ saysInToast?: boolean; /** A question after Publish. */ ask?: string;
  /** So long a picture is an empty box. */ pictureTakes?: number; /** This one stays an empty box (1 = the first). */ lostPicture?: number;
  /** A picture is shown while the site still works on it. */ looksReady?: boolean; /** The app does not recognize the pictures; the site counts them ("2 of 2"). */ unseen?: boolean;
  /** What a pop-up says after Publish; the editor stays behind it. */ news?: string; /** After Publish the editor stays, at the product's own address, without a word. */ staysOpen?: boolean;
  /** A press is taken, but nothing on the page tells so. */ silent?: boolean;
  personMs?: number;
}
export interface SavedProduct {
  category: string; subcategory: string; title: string; text: string; ai: boolean | null; seoTitle: string; seoText: string;
  prices: Record<string, string>; properties: string[]; values: Record<string, string>; chips: string[]; tags: string[]; gallery: string[]; sale: string | null;
}
export interface CreativeState {
  flags: CreativeFlags; notes: string[]; files: Array<{ kind: string; name: string; size: number }>; drafts: SavedProduct[]; published: SavedProduct[];
  tags(query: string): string[]; file(kind: string, file: { name: string; size: number }): { said?: string };
  save(product: SavedProduct): { id?: number; said?: string }; publish(product: SavedProduct): { said?: string };
}
export const KNOWN_TAGS: string[];
export const FORM: CreativeForm;
export const PRICES: Record<string, number>;
export function createCreativeState(flags?: CreativeFlags): CreativeState;
export function fakeProduct(n?: number, patch?: Partial<CreativeProduct>): CreativeProduct;
