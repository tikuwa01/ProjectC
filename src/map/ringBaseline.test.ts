// 環の配置と視点の数が、環をトラックで扱う作りに直す前と完全に同じか(体の形の型 段階 (1))。
// 数は JSON の文字で比べる(JSON の数は倍精度をそのまま表すので、完全に同じかを確かめられる)。
// 基準は「意図して見た目を変える」ときだけ書き直す(変更履歴と PR に、何が変わったかを書く):
//   npx vitest run src/map/ringBaseline.test.ts -u
import { describe, expect, it } from "vitest";
import { ringSnapshot } from "./ringSnapshot.test-util";

describe("環の配置と視点の数の基準", () => {
  it("直す前のコードの値と完全に同じ", async () => {
    await expect(JSON.stringify(ringSnapshot(), null, 1) + "\n").toMatchFileSnapshot("./fixtures/ring-baseline.json");
  });
});
