# 1株を足す手順(P5-2、2026-12-08)

実際の株を1株足すときの順番。作りの説明は docs/DESIGN.md 7.10〜7.12、決まりは SPEC.md 4章・7章。
■ はユーザーの確認で止まる所。

## 0. 前もって決めること(ユーザー)
- 株(RefSeq の完全ゲノムで、環状の染色体が1本のもの。SPEC.md Q-26)。
- 表示名・短い名前(`shortName`。**実際の株には必ず付ける**)。
- 初期データ(手書きの説明つきの遺伝子)は作らない(SPEC.md 7章)。

## 1. 形と色
1. 形の照合(■): BacDive か文献で細胞の形を確かめ、`appearance.shape`・`shapeSource`・`shapeCheck` を書く。
   - BacDive を見たら、その cell shape の語を `appearance.bacdiveCellShape` に配列で写す(記録がなければ `[]`。文献だけなら書かない)。書いたら `npm run check-shapes` を走らせ、未知の語や型の食い違いの警告がないか見る(SPEC.md 7章)。
   - その株の項目で確かめたら `verified`。近縁の株(派生株など)の項目だけなら `related_strain` とし、`shapeSource` に「どの株で確かめたか」と「その株そのものは未照合」を書く。
   - 型は `rod`・`coccus`・`vibrio`・`spiral`(docs/BODY_SHAPES_PLAN.md。vibrio・spiral は BacDive の語ではなく、分類学の記載と文献で決める)。弧菌・らせん菌は `appearance.shapeParams`(任意。SPEC.md 7章の範囲)で縦横比などを変えられる。書かなければ既定値。表にない形の株は、型を足すと決めるまで入れない。
2. 色の候補(■): SPEC.md 4章の決め方で2〜3組。`src/map/bodyColors.test.ts` のコントラストの条件を通すものだけ。画面写真(パソコン・スマートフォン縦。一覧と、タグで絞った株の視点)でユーザーが選ぶ。色を決めるまでは `available: false`。

## 2. strains.json
- 株: `id`・学名・株名・`displayName`・`shortName`・`displayOrder`・`locusTagLabel`・`locusTagSource`(`locusTagPattern`)・`uniprotOrganismId`(CDS に UniProt の番号がない株だけ)。
- DNA 分子: RefSeq の番号・長さ・環状。プラスミドがなければ `present: false` の枠を1つ。
- 長さ・環状・番号の形は、次の取得の要約で確かめるまでは、メモに unchecked と書く。

## 3. NCBI と UniProt の取得
```bash
npm run fetch-genes -- --strain <株の id>
```
- NCBI の E-utilities に、DNA 分子ごとに要約と GenBank の2回。1秒に3回以下。メールアドレスは送らない。
- 報告書(`data/generated/<株の id>.report.md`)で、長さ・環状・完全ゲノムか・番号の形・UniProt の照合の数を見る。照合の失敗が多い株は、ここで止めて報告する。
- 作られるもの: `data/generated/<番号>.genes.json`(配らない)、`public/neighbors/<番号>.json`(配る)。

## 4. 詳細(basic)と SQL
0. **replicons の行を先に入れる**(2026-12-08 に足した手順): 詳細の表は (株, DNA 分子) で `public.replicons` を参照する。行がないと部品の1つ目が外部キーで止まる(枯草菌 168 で起きた)。
   - `supabase/migrations/<日時>_add_<株>_replicon.sql` を作る。present な DNA 分子ごとに1行、長さは GenBank の LOCUS と取得の要約で確かめた値。`on conflict (strain_id, replicon_id) do update set length = excluded.length` で何度流しても同じにする。プラスミドがない株は染色体の1行だけ。
   - `npm test`(tests/replicons-migrations.test.ts)で、strains.json の present な DNA 分子がすべて migration にあることを確かめる。
   - ■ ユーザーが SQL Editor で、この migration を部品より先に流す。
```bash
npm run annotations -- plan-basic --strain <株の id>
npm run annotations -- fetch --batch basic-<株の id>.01   # バッチごと。UniProt に1秒1回
npm run annotations -- build --batch basic-<株の id>.01
npm run annotations -- check --batch basic-<株の id>.01
npm run annotations -- sql --batch basic-<株の id> --max-bytes 200000
npm run annotations -- check --batch basic-<株の id>
```
- `sql --batch basic-<株の id>` は、その株の全バッチをまとめて data/annotations/sql/basic-<株の id>/ に部品と manifest.json を作る。流す前の表の中身は、ほかのバッチ(試行・5.5b・先に入れた株)がコミット済みの annotations.json のとおり入っている、として数える。
- 照合に失敗した遺伝子があると plan-basic が止まる。data/annotations/excluded.json に理由つきで足す(取得の報告書から写す)。
- 正本は `data/annotations/basic-<株の id>.NN/`。SQL の部品と manifest(部品ごとの SHA-256・バイト数・期待件数)を push する。
- ■ ユーザーが SQL Editor で、部品を1つ目から順に流す(秘密のキーは Claude Code の環境に置かない)。
- 流したあと: `npm run test:rls`、`npm run check-tags`(公開用のキーで読むだけ。replicons の行と長さも確かめる)。

## 5. タグの索引と配るファイル
```bash
npm run tags
```
- `public/tags/<株の id>.json` ができる。`npm run build` の確認(check-dist)で、配るファイルに全遺伝子のファイルが混ざっていないことを確かめる。

## 6. 確かめ
- `npm run typecheck`・`npm run lint`・`npm test`・`npm run build`・`npm run test:e2e`・`npm run perf`。
- 画面写真(パソコン・スマートフォン縦)。■ ユーザーが実機で確かめる。
- PROGRESS.md に、崩れた所を保留事項として書く。docs/DATA_SOURCES.md に取得日と版を書く。
