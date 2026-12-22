// adobecategories.ts — Adobe Stock's categories, by the values of its own page
// (tab New, "Category"; read 2026-12-22). The names are Adobe's English ones.

export const ADOBE_CATEGORIES: ReadonlyArray<readonly [value: string, name: string]> = [
  ["10001", "Animals"], ["10092", "Buildings and Architecture"], ["10162", "Business"], ["10209", "Drinks"], ["10235", "The Environment"],
  ["10255", "States of Mind"], ["10283", "Food"], ["10432", "Graphic Resources"], ["10486", "Hobbies and Leisure"], ["10556", "Industry"],
  ["10584", "Landscapes"], ["10631", "Lifestyle"], ["10683", "People"], ["10733", "Plants and Flowers"], ["10778", "Culture and Religion"],
  ["10797", "Science"], ["10834", "Social Issues"], ["10868", "Sports"], ["10927", "Technology"], ["10958", "Transport"], ["10988", "Travel"],
];

export const GRAPHIC_RESOURCES = "10432";

/** What a run agrees to in the user's name, in Adobe's words (its "Terms and conditions" pop-up). */
export const ADOBE_STATEMENTS: readonly string[] = [
  "I reviewed the submission guidelines and confirm in particular that:",
  "I added a model release for each recognizable person.",
  "My content has no logos, trademarks or other Intellectual Property issues.",
  "My content is not titled to imply an actual depiction of newsworthy events.",
  "If my content is AI Generated, I have checked the box declaring so.",
  "If my content is AI Generated, I have not generated it with reference to other artist(s) in the prompt.",
  "I understand that my account can be suspended if I breach the guidelines.",
];
