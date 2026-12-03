import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkDist } from "../scripts/check-dist.js";

async function makeDist(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dist-"));
  for (const [name, content] of Object.entries(files)) {
    await mkdir(join(dir, name, ".."), { recursive: true });
    await writeFile(join(dir, name), content);
  }
  return dir;
}

describe("checkDist", () => {
  it("問題のない配信ファイルは通る", async () => {
    const dir = await makeDist({ "index.html": "<html></html>", "assets/app.js": 'const g={"locusTag":"b0344"}' });
    expect(await checkDist(dir)).toEqual([]);
  });

  it("全遺伝子ファイルが混ざると見つける(ファイル名・中身)", async () => {
    const dir = await makeDist({
      "assets/NC_000913.3.genes-abc.json": "{}",
      "assets/app.js": 'x={"locusTag":"b0001"}',
    });
    const labels = (await checkDist(dir)).map((f) => f.label);
    expect(labels).toContain("全遺伝子ファイル(ファイル名)");
    expect(labels).toContain("全遺伝子ファイルの中身(b0001)");
  });

  it("テスト専用の架空データが混ざると見つける", async () => {
    const dir = await makeDist({ "assets/app.js": 'id:"test-fictional-plasmid-strain"' });
    expect((await checkDist(dir)).map((f) => f.label)).toEqual(["テスト専用の架空データ"]);
  });
});
