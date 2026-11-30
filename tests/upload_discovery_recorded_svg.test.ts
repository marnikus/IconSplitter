// @vitest-environment node
// upload_discovery_recorded_svg.test.ts — the SVG a pair file RECORDS is the
// one SVG to upload (and the builder, same walk) lists (2026-11-30). A style
// registered from existing files keeps its SVG under the variant's own name
// (`…_bold_geometric_05.svg`), not `<stem>.svg` / `<stem>_v<N>.svg`; before,
// discovery only guessed the name from the stem and silently dropped the
// approved pair as "no valid SVG". The guessed name stays the fallback.
import { describe, expect, it } from "vitest";
import { serializePairMeta } from "../src/lib/pairmeta";
import { discoverUploadSources } from "../src/upload/discovery";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { svgVersion } from "./helpers/svgpair";

const DIR = "_split_output/2026-11/2026-11-09/cake_AI/split_01/_bold_geometric";
const AI = "cake_AI_01_bold_geometric.png";
const STEM = "cake_AI_01_bold_geometric";

function tree(files: Record<string, string>, svgNames: string[]): FakeDir {
  const root = new FakeDir("root");
  let node = root;
  for (const part of DIR.split("/")) { const d = new FakeDir(part); node.children.set(part, d); node = d; }
  const meta = pairFile(DIR, AI, { versions: svgNames.map((n, i) => svgVersion(`${DIR}/${n}`, { review: "approved", version: i + 1 })) });
  node.children.set(AI, new FakeFile(AI, 20, 3100, "ai"));
  node.children.set(`${STEM}.svg.json`, new FakeFile(`${STEM}.svg.json`, 10, 3300, serializePairMeta(meta)));
  for (const [name, text] of Object.entries(files)) node.children.set(name, new FakeFile(name, text.length, 3400, text));
  return root;
}

describe("the SVG the pair file records", () => {
  it("is listed even when its name is not <stem>[_vN].svg", async () => {
    const found = await discoverUploadSources(tree({ [`${STEM}_05.svg`]: "<svg/>" }, [`${STEM}_05.svg`]), { hideOutside: false });
    expect(found.excluded).toEqual([]);
    expect(found.rows).toHaveLength(1);
    expect(found.rows[0]).toMatchObject({ version: 1, svgPath: `${DIR}/${STEM}_05.svg`, svgName: `${STEM}_05.svg`, approvedValid: 1 });
  });

  it("a recorded file that is not on disk still falls back to the guessed name", async () => {
    const found = await discoverUploadSources(tree({ [`${STEM}.svg`]: "<svg/>" }, [`${STEM}_05.svg`]), { hideOutside: false });
    expect(found.rows[0]).toMatchObject({ svgPath: `${DIR}/${STEM}.svg` });
  });

  it("neither recorded nor guessed file on disk: still reported, never listed", async () => {
    const found = await discoverUploadSources(tree({}, [`${STEM}_05.svg`]), { hideOutside: false });
    expect(found.rows).toEqual([]);
    expect(found.excluded.map((e) => e.kind)).toEqual(["no-valid-svg"]);
  });
});
