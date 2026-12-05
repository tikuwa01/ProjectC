# DATA_SOURCES.md(取り込み元の利用条件と出典の書き方)

> 全遺伝子の詳細(SPEC.md 7章、タスク5.5)で使う取り込み元。**記憶では書かない**。確かめた日と、確かめた手段を必ず書く。
> 新しい取り込み元を使うときは、先にここに利用条件を書き、ユーザーの承認を得る。

## 確かめた状態(2026-12-05)
- この作業環境からは、www.uniprot.org・ftp.uniprot.org・geneontology.org・www.ncbi.nlm.nih.gov に接続できない(2026-12-05、ページの取得で確認)。そのため、**下の内容は Web 検索の結果(公式ページとその写し)から読んだもの**で、公式ページの原文はまだ直接読んでいない。
- タスク5.5a の前に、ユーザーにブラウザで下の「公式ページ」を開いてもらい、文言が変わっていないかを確かめる(または、これらのホストへの接続を許可して、ここで読む)。確かめたら、この節を更新する。

| 取り込み元 | 何を取るか | 利用条件(検索で確かめた内容) | 出典の書き方(サイトの表示) | 公式ページ |
|---|---|---|---|---|
| NCBI RefSeq(E-utilities) | 位置・遺伝子名・別名・産物名・種類 | NCBI は分子のデータ(GenBank など)の利用・再配布に制限を付けていない。ただし、登録者が権利を主張する可能性がある、との注意がある | 「NCBI RefSeq <アクセッション番号>(取得日 <日付>)」 | https://www.ncbi.nlm.nih.gov/home/about/policies/ |
| UniProt(rest.uniprot.org) | 推奨のタンパク質名、Function の文、キーワード、GO の番号、EC 番号、Swiss-Prot か TrEMBL か | CC BY 4.0(UniProt の配布物の README)。出典を示せば、加工・再配布してよい。加工したときは、加工したことを示す(CC BY 4.0 の条件) | 項目ごと: 「UniProt <番号>(リリース <2026_04 など>)、CC BY 4.0」。日本語の要約には「UniProt の Function の文を自動で要約(加工あり)」。サイトの出典の一覧に UniProt の論文(最新の Nucleic Acids Research の号) | https://www.uniprot.org/help/license |
| Gene Ontology(UniProt の項目に載る GO の番号) | 役割タグの元 | CC BY 4.0。使ったリリースを書くよう求めている。GO の論文を引用する | 「Gene Ontology(リリース <名前>)、CC BY 4.0」 | https://geneontology.org/docs/go-citation-policy/ |
| COG(NCBI) | **使わない** | データのファイルの利用条件の記載を、検索では見つけられなかった | — | https://www.ncbi.nlm.nih.gov/research/cog/ |

- EcoCyc・CyanoBase など、ここにない取り込み元は使わない(利用条件を確かめていない)。
- サイトの中に「出典とライセンス」の一覧を作る(タスク5.5a)。各遺伝子の詳細パネルには、項目ごとの出典を出す。

## 検索で読んだページ(2026-12-05)
- UniProt の README(写し): https://ddbj.nig.ac.jp/public/mirror_database/uniprot/knowledgebase/complete/LICENSE 、https://ddbj.nig.ac.jp/public/mirror_database/uniprot/README
- NCBI: https://ncbi.nlm.nih.gov/home/about/policies
- GO: https://geneontology.org/docs/go-citation-policy/
- COG: https://www.ncbi.nlm.nih.gov/research/cog-project/
