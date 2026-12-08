# DATA_SOURCES.md(取り込み元の利用条件と出典の書き方)

> 全遺伝子の詳細(SPEC.md 7章、タスク5.5)で使う取り込み元。**記憶では書かない**。確かめた日と、確かめた手段を必ず書く。
> 新しい取り込み元を使うときは、先にここに利用条件を書き、ユーザーの承認を得る。

## 1. 確かめた状態

| 対象 | 確かめた日 | 手段 | 状態 |
|---|---|---|---|
| UniProt の利用条件(License & disclaimer) | 2026-12-06 | ユーザーがブラウザで公式ページの原文を読んだ。Claude も同じ文を UniProt の REST API の help(`rest.uniprot.org/help/license`、ページの更新 2024-12-18)で読んで照合した | 確認済み |
| UniProt の引用 | 2026-12-06 | ユーザーがブラウザで公式ページ(How to cite us)を読んだ | 確認済み |
| UniProt REST API の使い方の決まり | 2026-12-06 | Claude が REST API の help(`api`・`programmatic_access`・`api_queries`・`pagination`・`rest-api-headers`・`api_retrieve_entries`)の原文を読んだ | 確認済み(下の 4章) |
| Gene Ontology の利用条件と引用(GO citation policy and license) | 2026-12-06 | ユーザーがブラウザで公式ページの原文を読んだ | 確認済み |
| NCBI の方針(Website and Data Usage Policies and Disclaimers) | 2026-12-06 | ユーザーがブラウザで公式ページの原文を読んだ | 確認済み |
| NCBI E-utilities の使い方の決まり | 2026-12-06 | ユーザーがブラウザで公式の説明ページ(https://www.ncbi.nlm.nih.gov/books/NBK25497/)の原文を読んだ | 確認済み(下の 5章) |
| EMBL-EBI の利用条件(Terms of Use、最終改訂 2026-10-14) | 2026-12-06 | ユーザーがブラウザで公式ページの原文を読んだ | 確認済み。ただし **rest.uniprot.org にこの条件がそのまま当てはまるかは未確認**(下の 4章) |
| UniProt の API の説明(Swagger)と、プログラムでの使い方のヘルプ | 2026-12-06 | ユーザーがブラウザで原文を読んだ | 確認済み(下の 4章) |
| COG(NCBI) | 2026-12-05 | 検索では、データのファイルの利用条件の記載を見つけられなかった | 使わない |

- この作業環境からは www.uniprot.org・ftp.uniprot.org・geneontology.org・www.ncbi.nlm.nih.gov に接続できない(2026-12-05 確認)。UniProt の help は、届く `rest.uniprot.org` の help の API で読める。

## 2. 取り込み元ごとの利用条件と出典の書き方

| 取り込み元 | 何を取るか | 利用条件 | 出典の書き方(サイトの表示) |
|---|---|---|---|
| NCBI RefSeq(E-utilities) | 位置・遺伝子名・別名・産物名・種類 | NCBI は分子のデータの利用・再配布に制限を付けていない。ただし、登録者が特許・著作権などを主張する場合がある、との注意がある。NCBI の免責と著作権の表示を、見える形で出す | 「NCBI RefSeq <アクセッション番号>(取得日 <日付>)」 |
| UniProt(rest.uniprot.org) | 推奨のタンパク質名、Function の文、キーワード、GO の番号、EC 番号、Swiss-Prot か TrEMBL か | CC BY 4.0(データベースの著作権のある部分すべて)。加工したときは、加工したことを示す(CC BY 4.0 の条件) | 項目ごと: 「UniProt <番号>(リリース <2026_04 など>)、CC BY 4.0」。日本語の要約には「UniProt の Function の文を自動で要約(加工あり)」 |
| Gene Ontology(UniProt の項目に載る GO の番号) | 役割タグの元 | CC BY 4.0。使ったリリースを書く | **リリース日 + DOI** で書く。例: 「Gene Ontology data from the 2024-01-17 release (DOI:10.5281/zenodo.10536401) is made available under the terms of the CC BY 4.0 license.」(実際に使うリリースの日付と DOI に置き換える) |
| COG(NCBI) | **使わない** | 利用条件の記載を見つけられなかった | — |

- EcoCyc・CyanoBase など、ここにない取り込み元は使わない(利用条件を確かめていない)。
- GO の注釈は UniProt の項目から取るので、GO のリリースは UniProt のリリースに含まれる GO の版になる。GO のリリース日と DOI は、UniProt が公表していない(2026-12-06 確認: Claude が UniProt 2026_04 のリリースノートと項目の GO の欄を、ユーザーが UniProt のヘルプの Gene Ontology と EBI の GOA のページ(最新版 248、2026-12-03。UniProt 2026_04 に対応する版の記載なし)を見た)。そのため、サイトの出典とライセンスの欄は「UniProt 2026_04 に含まれる GO の注釈。GO のリリース日と DOI は、UniProt が公表していないため、記載できません」と書く。
- **後で GO のデータを直接取るとき**は、そのときの GO のリリース日と DOI を、取得した日と一緒に記録し、上のリリース日 + DOI の書き方で出す。

### 引用する論文
- **UniProt**: UniProt Consortium. "UniProt: the Universal Protein Knowledgebase in 2025". Nucleic Acids Res. 53:D609–D617 (2025).
- **Gene Ontology**:
  - Ashburner et al. "Gene ontology: tool for the unification of biology". Nat Genet 25:25-9 (2000).
  - The Gene Ontology Consortium. "The Gene Ontology knowledgebase in 2026". Nucleic Acids Res., gkaf1292.

## 3. サイトの「出典とライセンス」のページ(計画。タスク5.5a で作る)
詳細パネルの項目ごとの出典に加えて、サイトに1ページ(または開閉できる欄)を作り、次を載せる。

- **CC BY 4.0 の表示**(UniProt と GO のそれぞれ): 作った人(UniProt Consortium / Gene Ontology Consortium)、著作権の表示、ライセンスの名前とリンク(CC BY 4.0)、免責、元へのリンク(UniProt・GO のサイトと、使ったリリース)。加工したもの(日本語の要約、タグへの変換)には、加工したことを書く。
- **UniProt の免責**: データの正しさは保証されないこと、利用による損害の責任を負わないこと。一部のデータには特許などの権利がある場合があり、無制限の利用許可は出せないこと。医学・遺伝の情報は研究・教育・情報提供のためで、医療の助言の代わりではないこと(原文の要約。ページには原文も載せる)。
- **GO**: 上のリリース日 + DOI の文と、2つの論文。
- **NCBI**: NCBI の免責と著作権の表示(登録者の権利がある場合があること)と、元へのリンク。
- 引用する論文の一覧(2章)。
- 自動で集めた詳細(自動収集・未確認)は、元のデータベースの内容を写し・要約したもので、このサイトが正しさを確かめたものではないこと。

## 4. UniProt REST API の使い方の決まり(2026-12-06 確認)
UniProt の help(Claude が REST API の help で読んだ)、Swagger の説明とプログラムでの使い方のヘルプ(ユーザーがブラウザで読んだ)より。
- **回数の上限、`User-Agent`、`email` の決まりは、どこにも書かれていない。**
- `stream` の窓口は重い処理なので、同時に受ける数に上限があり、多すぎると `429` を返す。そのときは、ページ送り(pagination)を使うか、あとでやり直す。
- 結果が多いときは、`stream` より、ページ送り(`search` の `size` と `cursor`、次のページは応答の `Link` 見出し)を勧めている。`size=500` を勧めている。途中で切れても、そのページからやり直せる。
- 応答の見出しで、使ったリリース(`X-UniProt-Release`、`X-UniProt-Release-Date`)が分かる。取り込みの記録に残す。

EMBL-EBI の利用条件(Terms of Use、最終改訂 2026-10-14。ユーザーが読んだ):
- 回数の数字はない。「他の人の利用を妨げる使い方はブロックされる」とある。
- データには、元の持ち主の条件以外の制限を足さない。出典の表示は、各サービスのページに従う(UniProt なら 2章・3章のとおり)。
- **rest.uniprot.org にこの条件がそのまま当てはまるかは未確認。** 当てはまるものとして、控えめに使う。

5.5a での使い方(方針):
- 控えめな頻度: 要求は1つずつ順番に送り、間をあける(同時に送らない)。
- `429`(や `503`)が返ったら、待ってからやり直す(待つ時間を少しずつ延ばす。応答に `Retry-After` があれば従う)。
- ページ送りで取る(`stream` は使わない)。

## 5. NCBI E-utilities の使い方の決まり(2026-12-06、公式の説明ページで確認)
- 1秒に3回まで(API キー付きは10回まで)。
- 大きな作業は、週末か、平日の米国東部時間 21:00〜5:00 に行う。
- 止められたときは、`tool` と `email` を NCBI に登録すると解除される。`email` は、ソフトの開発者本人の有効なアドレス。
- 問い合わせ先(窓口)は `eutils.ncbi.nlm.nih.gov`。
- 数百件は、EFetch(または EPost)でまとめて取る(1件ずつ取らない)。
- NCBI の免責と著作権の表示を、見える形で出す(3章)。

このプロジェクトでの決定(2026-12-06、ユーザー):
- `tool` は `projectc-fetch-genes`。
- **`email` は付けない**(個人のアドレスは出さない)。
- 1秒に3回以下を守る(要求の間を 0.34 秒以上あける)。API キーは使わない。
- 5.5a のお試し100件は少量なので、時間帯の指定はしない。
- **全遺伝子を取る段階(5.5b)になったら、`email` の扱いと実行する時間帯を、改めてユーザーに聞く。**

5.5a の取得プログラムに入れること:
- 待ち時間: NCBI は 0.34 秒以上あける。UniProt は順番に取り、`429`・`503` なら待ってからやり直す。
- まとめて取る: NCBI は EFetch(必要なら EPost)、UniProt はページ送り。
- 止まったときの再開: 取った応答は `.cache/` に置き、もう一度取らない。バッチごとに終わった印を付け、印のないところから続ける(SPEC.md 7章)。

## 6. 5.5a の前の確認
2026-12-06 に済んだ(1章の表)。残る未確認は、EMBL-EBI の利用条件が rest.uniprot.org にそのまま当てはまるか、だけ。控えめに使う方針(4章)で進める。

## 7. 株ごとの取得の記録(P5-2 から)
| 株 | NCBI RefSeq | NCBI の更新日 | 取得日 | UniProt の版 | 報告 |
|---|---|---|---|---|---|
| B. subtilis 168(`bsubtilis-168`) | NC_000964.3(4,215,606 bp、環状、完全ゲノム) | 2021-02-12 | 2026-12-08 | 2026_04 | data/generated/bsubtilis-168.report.md、data/annotations/basic-bsubtilis-168.NN/report.md |
| S. aureus NCTC 8325(`saureus-nctc8325`) | NC_007795.1(2,821,361 bp、環状、完全ゲノム。アセンブリ GCF_000013425.1) | 2016-08-03 | 2026-12-08 | 2026_04 | data/generated/saureus-nctc8325.report.md、data/annotations/basic-saureus-nctc8325.NN/report.md |
| S. elongatus PCC 7942(`synechococcus-pcc7942`) | NC_007604.1(2,695,903 bp、環状)と pANL NC_007595.1(46,366 bp、環状)。完全ゲノム、アセンブリ GCF_000012525.1 | 2026-04-16 | 2026-12-08 | 2026_04 | data/generated/synechococcus-pcc7942.report.md、data/annotations/basic-synechococcus-pcc7942.NN/report.md |

- 枯草菌 168 の UniProt の照合は、RefSeq の CDS にある UniProt の番号で行った(道A。生物で引く道Bは使っていない)。照合済み 4,155、UniProt の対応なし 363(RNA の遺伝子など)、照合に失敗 18(data/annotations/excluded.json に理由つきで記録し、詳細から外した)。
- 形は BacDive 136501(168 の派生株 168 CA、CIP 106309、Ref. #35922)の rod-shaped で確かめた(近縁株で確認。168 そのものの BacDive 1156 は未照合。この作業環境から bacdive.dsmz.de に接続できず、ユーザーが検索で確認した)。
- 黄色ブドウ球菌 NCTC 8325 の UniProt の照合は、生物(UniProt の生物 93061)の項目を遺伝子番号(SAOUHSC_、Ordered locus names)で引いて行った(道B)。照合済み 2,771、UniProt の対応なし 101(tRNA・rRNA などの RNA の遺伝子と偽遺伝子)、照合に失敗 0。プラスミドはない(RN4220 の pGO400・pRM27 は NCTC 8325 のアセンブリに入っていない)。
- 遺伝子名は NCBI(`/gene`)が 219 だけなので、NCBI に名前がない照合済みの遺伝子 604 は UniProt の主な遺伝子名を使い、詳細パネルに出どころを書いた(SPEC.md Q-30)。
- 形は BacDive 14451(SA113。保存株番号に NCTC 8325 を含む。CIP の記録、Ref. #116610)の coccus-shaped・グラム陽性で確かめた(近縁株で確認。NCTC 8325 そのものの項目は未照合。ユーザーが確認した)。
- S. elongatus PCC 7942 の UniProt の照合は、生物(UniProt の生物 1140)の項目を古い遺伝子番号(Synpcc7942_、pANL は Synpcc7942_B…。GenBank の `old_locus_tag`)で引いて行った(道B)。照合済み 2,620、UniProt の対応なし 156(tRNA・rRNA などの RNA の遺伝子・偽遺伝子と、RefSeq の注釈の作り直しで足された古い番号のない遺伝子)、照合に失敗 0。NC_007595.1 の NCBI の題は「plasmid 1」だが、配列が pANL(NC_004073.2)と同じ(始まりの位置だけが違う)なので pANL と呼ぶ。pANS(NZ_KT751091.1、7,842 bp)はアセンブリにない別の提出の記録なので使っていない。古い番号で照合できない遺伝子のうち、タンパク質の番号(WP_)と配列で対応づけられる4件(ndhL ほか)は入れていない(SPEC.md 7章)。
- 遺伝子名は NCBI(`/gene`)が 704 なので、NCBI に名前がない照合済みの遺伝子 171 は UniProt の主な遺伝子名を使い、詳細パネルに出どころを書いた(SPEC.md Q-30。例: kaiA・rpaA・cbbL)。
- 形は文献で確かめた: mBio 2021;12(4):e02696-20(PMC8406218)の本文「the rod-shaped cyanobacterium Synechococcus elongatus PCC 7942」と Goclaw-Binder et al. 2012。BacDive の PCC 7942 の項目(175151・176854、DSM 115314)には cell shape の記録がない(ユーザーが確認した)。
- 役割タグの対応表 第3版(2026-12-08-v3)の UniProt のキーワードの GO は、data/keyword-go.json(UniProt 2026_04、2026-12-08 取得)。

## 検索で読んだページ(2026-12-05)
- UniProt の README(写し): https://ddbj.nig.ac.jp/public/mirror_database/uniprot/knowledgebase/complete/LICENSE 、https://ddbj.nig.ac.jp/public/mirror_database/uniprot/README
- NCBI: https://ncbi.nlm.nih.gov/home/about/policies
- GO: https://geneontology.org/docs/go-citation-policy/
- COG: https://www.ncbi.nlm.nih.gov/research/cog-project/
