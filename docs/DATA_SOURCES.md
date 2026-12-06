# DATA_SOURCES.md(取り込み元の利用条件と出典の書き方)

> 全遺伝子の詳細(SPEC.md 7章、タスク5.5)で使う取り込み元。**記憶では書かない**。確かめた日と、確かめた手段を必ず書く。
> 新しい取り込み元を使うときは、先にここに利用条件を書き、ユーザーの承認を得る。

## 1. 確かめた状態

| 対象 | 確かめた日 | 手段 | 状態 |
|---|---|---|---|
| UniProt の利用条件(License & disclaimer) | 2026-12-06 | ユーザーがブラウザで公式ページの原文を読んだ。Claude も同じ文を UniProt の REST API の help(`rest.uniprot.org/help/license`、ページの更新 2024-12-18)で読んで照合した | 確認済み |
| UniProt の引用 | 2026-12-06 | ユーザーがブラウザで公式ページ(How to cite us)を読んだ | 確認済み |
| UniProt REST API の使い方の決まり | 2026-12-06 | Claude が REST API の help(`api`・`programmatic_access`・`api_queries`・`pagination`・`rest-api-headers`・`api_retrieve_entries`)の原文を読んだ | 一部確認(下の 4章) |
| Gene Ontology の利用条件と引用(GO citation policy and license) | 2026-12-06 | ユーザーがブラウザで公式ページの原文を読んだ | 確認済み |
| NCBI の方針(Website and Data Usage Policies and Disclaimers) | 2026-12-06 | ユーザーがブラウザで公式ページの原文を読んだ | 確認済み |
| **NCBI E-utilities の使い方の決まり** | 2026-12-06 | 公式の説明ページは reCAPTCHA で開けなかった。**検索結果の文言で補った** | **未確認**(下の 5章は検索結果から読んだ内容) |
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
- GO の注釈は UniProt の項目から取るので、GO のリリースは UniProt のリリースに含まれる GO の版になる。どのリリース日・DOI を書くかは、5.5a の取り込みのときに UniProt の項目から確かめて記録する(確かめられなければ、ユーザーに相談する)。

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

## 4. UniProt REST API の使い方の決まり(2026-12-06、REST API の help で確認)
- 1秒あたりの回数などの決まった上限は、読んだ help のページには書かれていない。
- `stream` の窓口は重い処理なので、同時に受ける数に上限があり、多すぎると `429` を返す。そのときは、ページ送り(pagination)を使うか、あとでやり直す。
- 結果が多いときは、`stream` より、ページ送り(`search` の `size` と `cursor`、次のページは応答の `Link` 見出し)を勧めている。`size=500` を勧めている。途中で切れても、そのページからやり直せる。
- 応答の見出しで、使ったリリース(`X-UniProt-Release`、`X-UniProt-Release-Date`)が分かる。取り込みの記録に残す。
- 利用者の名前やメールアドレスを付ける決まりは、読んだ help のページには書かれていない。
- 読んでいないもの: Swagger の説明(www.uniprot.org/api-documentation)と、EMBL-EBI 全体の利用条件(Terms of Use)。必要なら、ユーザーにブラウザで確かめてもらう(下の 6章)。

## 5. NCBI E-utilities の使い方の決まり(**検索結果から読んだ内容。公式の説明ページは未確認**)
- 1秒に3回まで(API キーがあれば 10回まで)。
- 要求に `tool`(プログラムの名前)と `email`(連絡先)を付ける。
- 問い合わせ先(窓口)は `eutils.ncbi.nlm.nih.gov`。
- NCBI の免責と著作権の表示を、見える形で出す(3章)。

5.5a の取得プログラムに入れること:
- 待ち時間: NCBI は要求の間を 0.34 秒以上あける(API キーなし)。UniProt はページ送りで1つずつ順に取り、`429`・`503` なら待ってからやり直す。
- `tool` と `email`: `tool` は一般的な名前(例 `projectc-fetch-genes`)。**`email` に何を入れるかはユーザーが決める**(ユーザーのメールアドレスは、ユーザーの許可なく外部に送らない)。決まるまでは `email` を付けずに、今の取得スクリプトと同じ少ない回数で取る。
- 止まったときの再開: 取った応答は `.cache/` に置き、もう一度取らない。バッチごとに終わった印を付け、印のないところから続ける(SPEC.md 7章、計画 C.8)。

## 6. 5.5a の計画の前に、ユーザーに確かめてほしいこと
UniProt REST API の使い方の決まりは、確かめる必要がある。5.5a では数百件をまとめて取るため。help のページで基本は確かめられた(4章)。残りは次の2つ。どちらも、この作業環境からは開けない。
1. **EMBL-EBI の利用条件(Terms of Use)**: https://www.ebi.ac.uk/about/terms-of-use 。UniProt は EMBL-EBI などが運営している。自動で大量に取るときの決まり(回数の上限、名前の付け方、禁止されていること)が書かれていれば、その文を教えてほしい。
2. **UniProt の API の説明(Swagger)**: https://www.uniprot.org/api-documentation/ 。回数の上限(rate limit)や、`User-Agent` などの決まりの記載があれば、その文を教えてほしい。

あわせて、E-utilities の公式の説明ページ(https://www.ncbi.nlm.nih.gov/books/NBK25497/ の「Usage Guidelines and Requirements」)を、ほかのブラウザや時間をおいて開けたら、1秒の回数と `tool`・`email` の決まりの原文を教えてほしい。開けなければ、5章のまま(検索結果から読んだ内容)で進め、未確認と書いておく。

## 検索で読んだページ(2026-12-05)
- UniProt の README(写し): https://ddbj.nig.ac.jp/public/mirror_database/uniprot/knowledgebase/complete/LICENSE 、https://ddbj.nig.ac.jp/public/mirror_database/uniprot/README
- NCBI: https://ncbi.nlm.nih.gov/home/about/policies
- GO: https://geneontology.org/docs/go-citation-policy/
- COG: https://www.ncbi.nlm.nih.gov/research/cog-project/
