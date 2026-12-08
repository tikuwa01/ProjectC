# 計画: S. elongatus PCC 7942 を足す(P5-2 の3株目、2026-12-08)

> **決定(2026-12-08 ユーザー)**: pANS は入れない(2章 (a))。色は A 若葉。形は `rod`・`verified`(mBio 2021;12(4):e02696-20、PMC8406218 と Goclaw-Binder ら 2012。BacDive の 175151・176854 には cell shape の記録がない)。遺伝子名は UniProt で補う。準備中の枠は外す(計画 A のあとで)。新しいタグ・ほかの株の retag は要らない。

手順は docs/ADDING_STRAINS.md のとおり。■ はユーザーの確認で止まる所。
この計画のために、NCBI と UniProt から実際の値を取って確かめた。仮の strains.json の項目で `fetch-genes` を走らせたが、取得したファイルと仮の項目はコミットしていない(元に戻した)。実装のときに同じ手順で取り直す。
NCBI には `tool=projectc-fetch-genes` を付け、1秒3回以下にした。`email` は付けていない(docs/DATA_SOURCES.md 5章の決定のとおり)。

## 1. 取得で確かめた値(2026-12-08)

| 項目 | 値 | 確かめ方 |
|---|---|---|
| 生物 | NCBI Taxonomy **1140**(「Synechococcus elongatus PCC 7942 = FACHB-805」) | esummary |
| アセンブリ | **GCF_000012525.1**(ASM1252v1)、Complete Genome、BioSample SAMN02598254。登録 2005-11-10、NCBI の更新 2026-04-16 | assembly の esummary |
| 染色体 | **NC_007604.1**、**2,695,903 bp**、環状、NCBI 更新 2026-04-16 | esummary と GenBank の LOCUS、fetch-genes の報告 |
| プラスミド(アセンブリの中) | **NC_007595.1**、**46,366 bp**、環状。題は「plasmid 1」だが、配列は **pANL**(NC_004073.2、46,366 bp)と同じで、始まりの位置だけが違う(環を回したもの) | elink(assembly → nuccore)、FASTA を比べた |
| pANS(小さいプラスミド) | **このアセンブリにない**。別の登録 **NZ_KT751091.1**(7,842 bp、環状、2015 年の Chen・Golden による別の提出、BioSample SAMN14226383)。遺伝子は5つで、番号は `HTF94_RS00005` の形(この株の番号の形ではない)。古い記録 NC_004990.1(pUH24、7,835 bp)は pANS の古い名前 | esearch・GenBank |
| 大きさ | **pANL が大きい(46,366)、pANS が小さい(7,842)**。ご記憶のとおり | 同上 |
| 新しいアセンブリ | GCF_062098628.1(2026-11、PCC 7942 野生型の別の分離株。染色体 2,695,900 + pANL。pANS はない)ほか、変異株・UTEX 2434・FACHB-805(断片)のもの。古典のアセンブリ GCF_000012525.1 を使う(論文で使われる番号 Synpcc7942_ がこれに付いているため) | assembly の esearch |
| 遺伝子 | **2,776**(染色体 2,721・pANL 55)。偽遺伝子 8、partial 5、join・原点またぎ 0 | `npm run fetch-genes -- --strain synechococcus-pcc7942`(仮の項目) |
| UniProt との照合 | **照合済み 2,620・対応なし 156・失敗 0**(UniProt 2026_04、生物 1140 の項目 2,751件、うち Swiss-Prot 497) | 同上。CDS に UniProt の番号がないので、生物で引く道 B |
| 遺伝子番号 | GenBank の `locus_tag` は `SYNPCC7942_RS00005` の形(RefSeq の新しい番号)。よく使う番号は `old_locus_tag` の **`Synpcc7942_0001`**(プラスミドは **`Synpcc7942_B2615`** のように B つき)。`locusTagSource: "old_locus_tag"`、`locusTagPattern: "^Synpcc7942_B?\\d{4}$"`(PCC 6803・枯草菌と同じ作り) | GenBank の先頭、報告 |
| 古い番号がない遺伝子 | **156**(染色体 149・pANL 7)。RefSeq の注釈の作り直しで足された遺伝子で、番号は `SYNPCC7942_RS…` のまま使う(PCC 6803 と同じ扱い)。内訳: tRNA 45・rRNA 6・hypothetical protein 76・ほか 29(ndhL・psaM などのタンパク質と、tmRNA などの RNA)。**対応なしの 156 はこれと同じ**(UniProt は古い番号で引くため) | 報告 |
| 周辺の遺伝子のファイル | public/neighbors/NC_007604.1.json 約 162 KB、NC_007595.1.json 約 4 KB | 同上 |
| UniProt の生物の番号 | **1140** を使う。ほかに、近い株 PCC 6301(Anacystis nidulans。番号 269084、2,564件)と、種(S. elongatus、32046、5,350件)がある。PCC 6301 は別の株なので使わない。照合の失敗が 0 なので、種で広げる必要もない | UniProt の件数 |

- 照合の失敗が 0 なので、excluded.json に足すものはない見込み。
- 気づいたこと: UniProt には古い番号の項目が 135件残っている。多くは pANS や古い配列の項目だが、ndhL(Synpcc7942_0413)・apt(Synpcc7942_2454)など、RefSeq の作り直しで古い番号が外れた遺伝子もある(GenBank では `SYNPCC7942_RS02105` の ndhL などとして、対応なしになる)。タンパク質の番号(WP_…)で照合すれば一部は拾えるが、今の道 B にない作りなので、今回は入れない。拾う作りが要るかは、ユーザーが決める(私のおすすめは入れない。ほかの株と同じ扱いにする)。
- **決定(2026-12-08 ユーザー): 4件は入れない。必要になったら足せる。** 調べた結果: 対応なし 156 のうち、RNA 55・偽遺伝子 5 はタンパク質の番号がない。残り 96 のうち、UniProt(生物 1140、まだどの遺伝子にも付いていない 135 項目)の RefSeq の参照(WP_)が GenBank の protein_id と同じで、配列も全長で同じものが **4件**(ndhL `SYNPCC7942_RS02105` → Q31R74、pANL の遺伝子名なし3件 `RS13460` → A8DZ37・`RS14205` → Q8KUT4・`RS13330` → A8DZ36)。候補が2つ以上になるものは 0。ほかに配列の一部だけが重なるもの7件(長さが違う。開始位置の違う別の注釈と見られ、同じとは言えない)は数えない。残る 92 は UniProt 側にその番号の参照がない。

### 1.1 遺伝子名(Q-30 の (b) をこの株にも使う)
- NCBI に名前があるのは **704 / 2,776(25%)**。kaiA・rbcL(cbbL)・rpaA などの有名な遺伝子にも名前がない。
- 黄色ブドウ球菌と同じ `uniprotSymbolFallback: true` にすると、UniProt から **171** 増えて **875(32%)**。例: kaiA・rpaA・cbbL・cbbS・ccmK3・ccmK4・argG・tatA。詳細パネルに「名前は UniProt から」が出る。
- 名前がない遺伝子は、番号(Synpcc7942_1234。短めで読める)で出る。
- **私のおすすめは fallback を使う**(Q-30 の決定のとおり。株の決まりの値を1つ足すだけ)。

## 2. pANS をどうするか ■
| 案 | 中身 |
|---|---|
| (a) アセンブリのとおり(おすすめ) | 染色体と pANL の2本だけ。PCC 6803 で、アセンブリにない小さいプラスミドを入れなかった決定(Q-18)と同じ。strains.json の株のメモに「pANS(NZ_KT751091.1、7,842 bp)は別の登録のため入れていない」と書く |
| (b) pANS も入れる | 3本目の環にする。ただし別の提出・別の BioSample で、遺伝子5つの番号は `HTF94_RS…` の形。UniProt の pANS の項目は番号がなく、照合は全部「対応なし」になる見込み。番号の形が混ざるので、取得の作りと URL のテストに手が要る |

- pANL の名前: 環の名前は「pANL」にする(NCBI の題は「plasmid 1」だが、配列が pANL と同じことを確かめたため。出典はメモに書く)。

## 3. 形(桿菌)の出典 ■
- 計画: `shape: "rod"`(今の型にある。S. elongatus は短い棒の形の単細胞)。
- この環境からは BacDive に届かない。■ ユーザーがブラウザで確かめてほしい。BacDive の検索に使う言葉:
  1. `Synechococcus elongatus PCC 7942`(この株そのもの。あれば `shapeCheck: "verified"`)
  2. 同じ株の別名: `Anacystis nidulans R2`、`PCC 7942`、`UTEX 2434`、`FACHB-805`、`ATCC 33912`(番号が違えば、その項目の保存株の番号に PCC 7942 があるかを見る)
  3. 近い株: `Synechococcus elongatus PCC 6301`(`Anacystis nidulans`、`UTEX 625`、`ATCC 27144`)。これで確かめたら `shapeCheck: "related_strain"`、`shapeSource` に「近縁株で確認。PCC 7942 そのものは未照合」と書く。
  4. 種の名前だけ: `Synechococcus elongatus`(いくつか出れば、cell morphology の欄)
- 確かめるまでは、strains.json のメモに unchecked と書く(CLAUDE.md のルール7)。

## 4. 色 ■(写真 `B-compare-list.png`・`B-compare-photosynthesis.png` と各写真)
3つとも `src/map/bodyColors.test.ts` のコントラストの条件を通る。ΔE2000(塗り / 縁)は大きいほど見分けやすい(およそ 2 で見分けられ、10 を超えるとはっきり違う)。

| 案 | 塗り / 縁 | PCC 6803(青緑) | 黄色ブドウ球菌(山吹) | 大腸菌(琥珀) | 枯草菌(ばら) | 青(ヒット)と縁 | 塗りの上の青 / 橙 |
|---|---|---|---|---|---|---|---|
| A 若葉(PLAN.md の案) | #e8f5dc / #3f6212 | 8.9 / 23.5 | 9.9 / 31.5 | 10.0 / 32.2 | 22.0 / 63.6 | 58.4 | 4.56 / 2.81 |
| B 萌黄(明るい黄緑) | #ecfccb / #4d7c0f | **14.9** / 25.0 | **6.4** / 36.4 | 13.0 / 33.1 | 27.7 / 68.6 | 61.3 | 4.76 / 2.94 |
| C 藤(緑でない色) | #f1edfb / #5b21b6 | 16.2 / 39.4 | 26.8 / 47.2 | 16.2 / 57.1 | **5.5** / 28.7 | **19.9** | 4.49 / 2.77 |

- PLAN.md の色の表には「PCC 6803 と塗り ΔE 12」とあるが、これは別の計算(CIE76)の値。ほかの株と同じ ΔE2000 で計り直すと 8.9。実装のときに PLAN.md の表を直す。
- A: シアノバクテリアの緑(クロロフィル)の系統で、PCC 6803 の青緑と分けた色。塗りは PCC 6803 と 8.9 でやや近いが、縁は 23.5 離れている。一覧では形(PCC 6803 は丸、PCC 7942 は棒)でも分かる。
- B: 塗りを黄緑に寄せて PCC 6803 と離した。その分、黄色ブドウ球菌の山吹に近い(塗り 6.4)。ただし形は違う(黄色ブドウ球菌は丸)。
- C: 緑でない色にしたもの。ほかの4株のどれとも縁がはっきり違うが、塗りは枯草菌のばらと近い(5.5)。縁とヒットの青の差も 19.9 と小さめ(ほかは 56 以上)。色素の色の系統からは外れる(SPEC.md 4章「特徴的な色素がある菌はその色の系統」)。
- 一覧の写真は、準備中の枠を残した6つ(2段)で撮った(5章を参照)。
- **私のおすすめは A(若葉)**。色素の系統に合い、どの株とも縁がはっきり違う(23 以上)。もっと PCC 6803 と分けたいなら B。
- 色を決めるまで `available: false`。

## 5. タグ ■
今の対応表(2026-12-08-v3、50タグ)で、UniProt の 2,620件のキーワードと GO から見積もった(SPEC.md 7章の決まりのまま)。

- タグの数: **47 種**。多い順に 酵素(その他) 416・輸送 255・**光合成 144**・補酵素・ビタミン合成 84・転写制御 82・アミノ酸合成 78・リボソーム 66・タンパク質分解 66 …。
- シアノバクテリアのタグは、**今あるタグで付く**(PCC 6803 のために作ったもの)。
  - 概日時計(circadian-clock) **8**: kaiA・kaiB・kaiC・rpaA・cikA・ldpA など。PCC 6803 も 8。
  - 炭素濃縮(carbon-concentration) **13**: ccmK2・ccmK3・ccmK4・ccmL・ccmP など。PCC 6803 は 14。
  - 光合成 144、色素(光捕集など) 49、光化学系II 30、光化学系I 12、電子伝達 56。
- **新しいタグは要らない見込み(0)**。今のタグに当たらないキーワードで多いのは、Ribonucleoprotein 57・rRNA-binding 45(リボソームのタンパク質で、もうリボソームのタグがある)、Glycosyltransferase 42・Translocase 38(酵素の種類で、ほかの株にも同じようにある)。どれも PCC 7942 に特有ではない。
- 気になる点: 「病原性・毒素」が **3** 遺伝子に付く(vapC 3つ。キーワード Toxin による。同時に「毒素-抗毒素」も付く)。PCC 6803 でも同じ理由で 2 付いている(第3版を決めたときに見たもの)。気になるなら、流す前の報告で例を出す。
- **ほかの株への影響: なし**。対応表を変えないので、ほかの4株の retag と SQL は要らない。

## 6. 未分類の見積もり(流す前の報告で、実際の数を出す)
- 未分類 **1,212 / 2,776(43.7%)**。内訳は、UniProt がないもの 156、UniProt があってタグにできるキーワードや GO がないもの 1,056(うち GO もないもの 796)。
- 参考: 黄色ブドウ球菌 1,187 / 2,872(41%)、枯草菌 1,630 / 4,536(36%)、PCC 6803 2,106 / 3,749(56%)。

## 7. 準備中の枠をどうするか ■
- SPEC.md 4章には「P5-2 の3株が入るまで最後に残し、入った時点で外す」と決まっている(2026-12-08 ユーザー)。PCC 7942 が3株目なので、**決まりのとおりなら、このタスクで外す**。
- 外すと一覧は5株になり、今の決まり(1行に最大5株)では5つが1行に並ぶ。スマートフォン縦では株名が出ない株が出る(docs/PHONE_LIST_NAMES_PLAN.md)。**そのため、計画 A を先に入れる**のがよい。
  - 参考: 準備中を残すと6つになり、今の決まりでも 3 + 3 の2段になって、名前は全部出る(写真 `B-compare-list.png`)。
- 外すときに直すもの: data/strains.json の `placeholder-2` を消す。準備中を使う e2e(触れると「この細菌のデータは準備中です」)とテストは、テスト用の株のデータ(fixture)に準備中の枠を残して確かめ続ける(作りは消さない。あとで株を足す予定を見せたくなったときに使える)。
- **私のおすすめ**: 決まりのとおり外す。計画 A(2段)を先に入れる。

## 8. 作業の順番
1. **SPEC・DESIGN・PLAN を先に直す**: 一覧に PCC 7942、準備中を外す(7章)、色、pANS の決定(2章)。変更履歴に1行足す。
2. **strains.json**: id `synechococcus-pcc7942`、学名 Synechococcus elongatus、株名 PCC 7942、`displayName` 「S. elongatus PCC 7942」、`shortName` 「PCC 7942」(案)、`displayOrder` 5。そのほかの値は次のとおり。
   - `locusTagLabel` 「遺伝子番号(Synpcc7942)」、`locusTagSource: "old_locus_tag"`、`locusTagPattern: "^Synpcc7942_B?\\d{4}$"`、`uniprotOrganismId: 1140`、`uniprotSymbolFallback: true`
   - 染色体 `synechococcus-pcc7942:chr`(NC_007604.1、2,695,903、環状)と、pANL `synechococcus-pcc7942:pANL`(NC_007595.1、46,366、環状)。
   - 色と形は決まるまで仮にして、`available: false`。
3. **replicons の migration(部品より先に作る)**: `supabase/migrations/<日時>_add_synechococcus_pcc7942_replicons.sql` に **2行**(染色体 2,695,903・pANL 46,366。pANS を入れる (b) なら3行)。`on conflict (strain_id, replicon_id) do update set length = excluded.length`。`npm test` の tests/replicons-migrations.test.ts で strains.json と合うことを確かめる。
4. **取得**: `npm run fetch-genes -- --strain synechococcus-pcc7942`。報告書の数がこの計画の1章と同じか確かめる(違えば止めて報告する)。
5. **詳細(basic)**: `plan-basic --strain synechococcus-pcc7942`(200件ずつ、約 14 バッチ)→ バッチごとに `fetch`(UniProt に1秒1回)・`build`・`check` → `sql --batch basic-synechococcus-pcc7942 --max-bytes 200000` → `check --batch basic-synechococcus-pcc7942`。
   - 見込み: 2,776 遺伝子、項目 約 19,000 行、部品 約 26 本。表全体は 15,748 / 110,721 から **18,524 / 約 130,000** になる(manifest に正確な期待件数)。
6. `npm run tags`(public/tags/synechococcus-pcc7942.json)、流す前の報告(docs/SYNECHOCOCCUS7942_PRE_SQL_REPORT.md)。
7. ■ 色・形の出典・pANS・準備中の決定。報告を見てもらう。
8. ■ ユーザーが SQL Editor で、**replicons の migration → 部品 001〜** の順に流す(retag の SQL はない)。毎回 manifest と件数を比べる。
9. `npm run test:rls`・`npm run check-tags`(replicons の行と長さ、全遺伝子の role_tags・role_tags_go を正本と索引で照合)。
10. 色を決めたら `available: true`、準備中を外す。e2e(5株にしたことによる期待値の直し: 最後の株が PCC 7942、「探す」の recA が5株、準備中の e2e は fixture で)、`npm run perf`(5株目の場面を足す)、写真(パソコン・スマートフォン縦: 一覧、タグ「光合成」で絞った株の視点、詳細で名前が UniProt から の遺伝子(kaiA))。
11. docs/DATA_SOURCES.md(取得日と版)、PROGRESS、push、PR の場所を伝える。■ 実機の確認。

## 9. 気をつけること
- 計画 A を先に入れないと、準備中を外した時点でスマートフォン縦の一覧の名前が欠ける(7章)。
- 株の視点の引き出し線が株名を横切る(写真 `A-wakaba-phone-2-photosynthesis.png` の「petA ほか3」)。計画 A の引き出し線の直しで一緒に直る見込み。
- 性能: 5株目は環が2つ増える。画面の外の株は描かない作り(`ringNearViewport`)なので、株の視点の重さは変わらない見込み。perf で確かめる。
- 秘密のキーは Claude Code の環境に置かない。SQL はユーザーが流す。

## 10. 写真(この計画のために撮ったもの。コミットはしていない)
仮の索引(この計画の見積もりから作ったもの)と、偽の訪問者の遺伝子で撮った。一覧は準備中の枠を残した6つ。
- `B-compare-list.png`: 3案の一覧(スマートフォン縦)。
- `B-compare-photosynthesis.png`: 3案の株の視点(タグ「光合成」144件、スマートフォン縦)。
- 各案のパソコンとスマートフォン縦: `<案>-pc-1-list.png`・`<案>-pc-2-photosynthesis.png`・`<案>-phone-1-list.png`・`<案>-phone-2-photosynthesis.png`。
