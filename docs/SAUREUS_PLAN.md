# 計画: 黄色ブドウ球菌 NCTC 8325 を足す(P5-2 の2株目、2026-12-08)

手順は docs/ADDING_STRAINS.md のとおり。■ はユーザーの確認で止まる所。
この計画のために、NCBI と UniProt から実際の値を取って確かめた(取得したファイルはコミットしていない。実装のときに同じ手順で取り直す)。

## 1. 取得で確かめた値(2026-12-08)

| 項目 | 値 | 確かめ方 |
|---|---|---|
| 染色体 | **NC_007795.1**、**2,821,361 bp**、環状、complete genome、NCBI 更新 2016-08-03(作成 2006-02-18) | E-utilities の esummary と GenBank の LOCUS |
| アセンブリ | GCF_000013425.1(ASM1342v1)、Complete Genome、RefSeq の reference genome、strain NCTC 8325(BioSample SAMN02604235) | assembly の esummary |
| プラスミド | **なし**。アセンブリの RefSeq の配列は NC_007795.1 の1本だけ(assembly → nuccore のリンク)。「NCTC 8325 の plasmid」で RefSeq を探すと2件出るが、どちらも派生株 RN4220 に入れたプラスミド(pGO400・pRM27)で、このアセンブリのものではない | elink・esearch |
| 遺伝子 | **2,872**(偽遺伝子 30、join・原点またぎ・partial は 0) | `npm run fetch-genes -- --strain saureus-nctc8325`(仮の strains.json の項目で試した) |
| UniProt との照合 | **照合済み 2,771・対応なし 101・失敗 0**(UniProt 2026_04、生物 93061 の項目 2,891件、うち Swiss-Prot 817) | 同上。CDS に UniProt の番号がないので、生物で引く道 B(`uniprotOrganismId: 93061`) |
| 対応なしの内訳 | tRNA 59、rRNA などの RNA 39、偽遺伝子 3 | 産物名から |
| 遺伝子番号 | GenBank の `locus_tag` がそのまま **SAOUHSC_00001** の形(old_locus_tag ではない)。`locusTagSource: "locus_tag"`、`locusTagPattern` は不要 | GenBank の先頭 6 kbp |
| 周辺の遺伝子のファイル | public/neighbors/NC_007795.1.json 約 166 KB | 同上 |

- 照合の失敗が 0 なので、excluded.json に足すものはない見込み(実装のときに 0 でなければ、枯草菌と同じく理由つきで足す)。
- NCBI には `tool=projectc-fetch-genes` を付け、1秒3回以下にした。**`email` は付けていない**。docs/DATA_SOURCES.md 5章の決定(2026-12-06、「email は付けない。個人のアドレスは出さない」)のとおり。付けるなら、その決定を変えることになるので、ユーザーが決める(今回の取得は数回なので、付けなくても問題はない)。

### 1.1 気になる点: 遺伝子名がほとんどない(SPEC.md Q-30 に足した)
- NCBI の GenBank に遺伝子名(`/gene`)があるのは **219 / 2,872(8%)** だけ。gyrA・gyrB なども名前がない。
- 今の決まり(SPEC.md Q-03)では、地図の名前は NCBI の遺伝子名で、ないときは遺伝子番号になる。そのため地図の名前は、ほとんどが `SAOUHSC_0004…` や、まとめた「SAO ×6」になる(写真 `sau-transport-labels.png`)。
- UniProt には、あと **611 遺伝子**の名前がある(gyrA・gyrB・purA・walR など)。合わせると 830(29%)。
- 参考: 大腸菌 4,651/4,651、枯草菌 4,469/4,536、PCC 6803 790/3,365(Kazusa の番号 sll0252 などは短いので読める)。
- 案:
  - (a) 今の決まりのまま(NCBI の名前だけ。UniProt の名前は別名にして、探せるようにする)。地図は番号ばかりになる。
  - (b) NCBI に名前がないときだけ、UniProt の遺伝子名を地図の名前に使う。詳細パネルに「名前は UniProt から」と書く。Q-03 の決まりを足すことになる。
  - (c) (a) のままで、地図の上の番号を短く見せる(例「SAOUHSC_00005」→「00005」)。
- **私のおすすめは (b)**。番号だけの地図は、この株では使いにくい。出どころは詳細パネルで分かるようにする。決めるのはユーザー。

## 2. 形(球菌)の出典 ■
- この環境からは BacDive・英国の菌株保存機関(culturecollections.org.uk)・NCBI の Web ページに届かない。NCBI の BioSample(SAMN02604235)には形の項目がない。
- 計画: `shape: "coccus"`(今の型にある。PCC 6803 と同じ形)。
- ■ ユーザーがブラウザで次のどちらかを確かめ、結果を教えてほしい。
  1. BacDive で「NCTC 8325」の項目があれば、その cell morphology。あれば `shapeCheck: "verified"`。
  2. なければ、近縁の株(例: S. aureus subsp. aureus の基準株)の BacDive の項目。`shapeCheck: "related_strain"`、`shapeSource` に「近縁株で確認。どの株で確かめたか。NCTC 8325 そのものは未照合」と書く。
- 確かめるまでは、strains.json のメモに unchecked と書く(CLAUDE.md のルール7)。

## 3. 色 ■(写真 `compare-colors.png` とパソコン・スマートフォン縦の各写真)
3つとも `src/map/bodyColors.test.ts` のコントラストの条件を通る(文字 4.5 以上、環・目盛り・縁 3 以上、灰と橙が下がりすぎない、ほかの株と違う)。

| 案 | 塗り / 縁 | 大腸菌との差(ΔE2000、塗り / 縁) | 青(ヒット)と縁の差 | 橙(訪問者)と縁の差 | 塗りの上のコントラスト(青 / 橙) |
|---|---|---|---|---|---|
| A 金色(案) | #fdf7d0 / #854d0e | **6.5 / 9.0**(近い) | 51.0 | 22.6 | 4.77 / 2.94 |
| B 山吹(黄を強めた金) | #fef9c3 / #713f12 | 10.0 / 15.2 | 48.8 | 28.4 | 4.81 / 2.97 |
| C 黄緑(金でない色) | #eef7d6 / #3f6212 | 9.4 / **32.2** | 58.4 | 43.7 | 4.65 / 2.87 |

- 参考: 大腸菌の縁と橙(訪問者)の差 13.4。ΔE2000 はおよそ 2 で見分けられ、10 を超えるとはっきり違う、の目安。
- 1. 札・ヒットの青との見分け: 3案とも、青のヒットはよく見える(縁との差 48 以上)。訪問者の札(琥珀)は詳細パネルの白い所に出るので、体の色とは並ばない。地図の上の訪問者の目盛り(橙)は、塗りの上で 2.9 前後(今の大腸菌の 2.84 と同じくらい)。
- 2. 大腸菌との見分け: A は塗りが近い(6.5)。一覧では形(大腸菌は棒、黄色ブドウ球菌は丸)で分かるが、寄ると塗りだけになる。B は金のまま差を広げた。C は縁の色がはっきり違う。
- 見つけたこと: 金色(A・B)は、黄色ブドウ球菌の名前の「黄金色」(カロテノイドの色素 staphyloxanthin)に合う。この株の「光捕集・色素」のタグ 6件は、この色素を作る酵素(crtM・crtN・crtP・crtQ・aldH1。UniProt のタンパク質名で確かめた)。
- **私のおすすめは B(山吹)**。金のまま、大腸菌と差が出る。もっとはっきり分けたいなら C。
- 色を決めるまで `available: false`。

## 4. タグ ■
今の対応表(2026-12-08、49タグ)で、UniProt の 2,771件のキーワードと GO から見積もった(SPEC.md 7章の決まりのまま)。

- タグの数: **43 種**。多い順に 酵素(その他) 436・輸送 323・転写制御 143・細胞壁 77・アミノ酸合成 77・リボソーム 68 …。抗生物質耐性 17(今ある1つのタグ `antibiotic-resistance` のまま。薬ごとには分けない)。
- 今のタグに当たらないキーワードで、いちばん多いのは **Virulence(KW-0843)84 遺伝子**。次は Ribonucleoprotein 57・rRNA-binding 49(リボソームのタンパク質で、もうリボソームのタグがある)、Nickel transport 34(多くは「輸送」がもう付く)。
- **新しいタグの案(1つ、目安の3つ以内)**: 「病原性・毒素」(id `virulence`。キーワード Virulence KW-0843、Toxin KW-0800、Cytolysis KW-0204、Hemolysis KW-0354)。
  - この株で 89 遺伝子に付く。そのうち 40 は今は未分類、5 は受け皿のタグだけ。例: プロテイン A(spa)、補体の阻害タンパク質、VII 型分泌系(esxA・esaA・essC)、溶血素、LrgA・LrgB。
  - 名前は、今ある「毒素-抗毒素」(細菌の中の毒素と抗毒素の組。別のもの)と取り違えないようにした。名前はユーザーが決める。
  - ほかの株にも付く: 枯草菌 10・大腸菌 9・PCC 6803 2(計 21 遺伝子)。採るなら、Q-24 と同じく3株の `retag` と、その遺伝子だけの小さい SQL(1本の見込み)が要る。GO の穴埋め(B1)も、このキーワードの GO を `npm run role-tag-go -- --fetch` で取り直す。
- 足さない案: 新しいタグなし。この株の未分類が 40 多いまま。
- 小さい足し: Teichoic acid biosynthesis(KW-0777、12 遺伝子。グラム陽性菌の細胞壁の成分)を今の「細胞壁」のタグに足す。新しいタグではない。採るかはユーザーが決める。
- **私のおすすめ**: 「病原性・毒素」を足す。KW-0777 を「細胞壁」に足す。

## 5. 未分類の見積もり(流す前の報告で、実際の数を出す)
- 今の対応表のまま: 未分類 **1,227 / 2,872(43%)**。内訳は、UniProt があってタグにできるキーワードや GO がないもの 1,126(うち GO もないもの 838)、UniProt がないもの 101。
- 「病原性・毒素」を足すと 約 1,187。
- 参考: 枯草菌 1,630 / 4,536(36%)、PCC 6803 2,106 / 3,749(56%)。
- 流す前の報告(docs/<株>_PRE_SQL_REPORT.md。Q-24 と同じ形)には、次を書く。
  - 未分類の数
  - タグごとの件数と例(5件)
  - 新しいタグが付く遺伝子の例。ほかの株に付く分も含める。
  - 置き換え(受け皿のタグが外れる)の数

## 6. 作業の順番
1. **SPEC・DESIGN・PLAN を先に直す**: Q-30(遺伝子名)とタグの決定を書く。変更履歴に1行足す。
2. **strains.json**: id `saureus-nctc8325`、学名 Staphylococcus aureus subsp. aureus、株名 NCTC 8325、`displayName` 「S. aureus NCTC 8325」、`shortName` 「Sau 8325」(案)、`displayOrder` 4(準備中の枠は 5 へ)。そのほかの値は次のとおり。
   - `locusTagLabel` 「遺伝子番号(SAOUHSC)」、`locusTagSource: "locus_tag"`、`uniprotOrganismId: 93061`
   - 染色体 `saureus-nctc8325:chr`(NC_007795.1、2,821,361、環状)。プラスミドは `present: false` の枠を1つ。
   - 色と形は決まるまで仮にして、`available: false`。
3. **replicons の migration(部品より先に作る。今回は忘れない)**: `supabase/migrations/<日時>_add_saureus_nctc8325_replicon.sql` に染色体1行(2,821,361)。`npm test` の tests/replicons-migrations.test.ts で、strains.json と合うことを確かめる。
4. **取得**: `npm run fetch-genes -- --strain saureus-nctc8325`。報告書の数がこの計画の1章と同じか確かめる(違えば止めて報告する)。
5. (Q-30 で (b) なら)取得スクリプトの名前の決まりを直す。単体テストを足し、出どころを詳細パネルに出す。
6. (新しいタグを採るなら)対応表の第3版、`role-tag-go -- --fetch`、3株の `retag` と、変わる遺伝子だけの SQL。
7. **詳細(basic)**: `plan-basic --strain saureus-nctc8325`(200件ずつ、約 15 バッチ)→ バッチごとに `fetch`(UniProt に1秒1回)・`build`・`check` → `sql --batch basic-saureus-nctc8325 --max-bytes 200000` → `check --batch basic-saureus-nctc8325`。
   - 見込み: 2,872 遺伝子、項目 約 19,000 行、部品 約 25 本。表全体は 12,876 / 91,186 から 約 15,748 / 約 110,000 になる(manifest に正確な期待件数)。
8. `npm run tags`(public/tags/saureus-nctc8325.json)、流す前の報告。
9. ■ 色・形の出典・タグ・Q-30 の決定。報告を見てもらう。
10. ■ ユーザーが SQL Editor で、**replicons の migration → retag の SQL(あれば)→ 部品 001〜** の順に流す。毎回 manifest と件数を比べる。
11. `npm run test:rls`・`npm run check-tags`(replicons の行と長さ、全遺伝子の role_tags・role_tags_go を正本と索引で照合)。
12. 色を決めたら `available: true`。e2e(4株にしたことによる期待値の直し。黄色ブドウ球菌で「タグで全遺伝子のヒットが出る」の確かめ)、`npm run perf`(4株目の場面を足す)、写真(パソコン・スマートフォン縦: 一覧、タグで絞った株の視点、詳細)。
13. docs/DATA_SOURCES.md(取得日と版)、PROGRESS、push、PR の場所を伝える。■ 実機の確認。

## 7. 気をつけること
- 性能: 4株目は環が1つ増える。画面の外の株は描かない作り(`ringNearViewport`)なので、株の視点の重さは変わらない見込み。perf で確かめる。
- 一覧の幅: 4株と準備中の枠で、スマートフォン縦の一覧が詰まるかもしれない。写真で確かめる。
- 「光捕集・色素」が黄色ブドウ球菌に 6件付く(カロテノイドの合成。光合成ではない)。タグの名前が光合成の色素を思わせるので、気になるなら報告に書く。
- 秘密のキーは Claude Code の環境に置かない。SQL はユーザーが流す。

## 8. 写真(この計画のために撮ったもの。コミットはしていない)
仮の索引(この計画の見積もりから作ったもの)と、偽の訪問者の遺伝子(visA、600,000 付近)で撮った。
- `compare-colors.png`: 3案を並べたもの。一覧(左の大腸菌と比べる)、訪問者の札と体の色、ヒットの青。
- 各案のパソコンとスマートフォン縦: 一覧と、タグ「輸送」(323件)で絞った株の視点。
- `sau-transport-labels.png`: 地図の名前が番号ばかりになる様子(1.1)。
