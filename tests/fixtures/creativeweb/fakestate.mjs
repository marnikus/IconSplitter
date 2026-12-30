// fakestate.mjs — what the stand-in Creative Market keeps on its server: the tags it knows, the files
// it was sent, and the products that were saved or published.

export const KNOWN_TAGS = ["icons", "vector", "outline", "food", "healthy", "apple", "banana", "web design", "kitchen", "wedding"];

export function createCreativeState(flags = {}) {
  const site = {
    flags, notes: [], files: [], drafts: [], published: [],
    tags: (query) => (query === "" ? (flags.listsAll === true ? KNOWN_TAGS : []) : KNOWN_TAGS.filter((tag) => tag.includes(query.toLowerCase().replace(/s$/, "")))),
    file(kind, file) {
      if (flags.refuseFile === kind) return { said: "Upload failed: this file type is not supported" };
      site.files.push({ kind, name: file.name, size: file.size });
      return {};
    },
    save(product) {
      if (flags.refuseSave !== undefined) return { said: flags.refuseSave };
      site.drafts.push(product);
      return { id: 1000 + site.drafts.length };
    },
    publish(product) {
      if (flags.refusePublish !== undefined) return { said: flags.refusePublish };
      site.published.push(product);
      return {};
    },
  };
  return site;
}

export const PRICES = { Personal: 14, Commercial: 17, "Extended Commercial": 56 };

/** One product as the app asks for it; `n` makes it another one. */
export const fakeProduct = (n = 1, patch = {}) => ({
  id: `item-${n}`, title: `Healthy food icons ${n}`, paragraphs: ["Concepts of healthy natural nutrition. Basket apple banana pear & lemon", "Included files: SVG, EPS and JPG in one ZIP."],
  tags: ["icon", "vector", "banana", "Harvest"], seo: { title: `Healthy food icons ${n}`, description: "Concepts of healthy natural nutrition." }, size: "5500x3000", prices: PRICES,
  files: { sale: `C:/box/food-${n}.zip`, previews: [`C:/box/food-${n}.jpg`, `C:/box/food-${n}_white.jpg`] }, ...patch,
});

export const FORM = { category: "Icons", subcategory: "Outline", dpi: 72, properties: ["Layered", "Dimensions", "DPI", "Vector"], ai: false };
