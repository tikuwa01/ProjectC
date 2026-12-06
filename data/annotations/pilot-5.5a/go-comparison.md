# 役割タグ: 「表の側を足す」と「GO を足す」の比較(試行 pilot-5.5a の「未分類」40件)

> 2026-12-06 作成。5.5b の前に、役割タグに GO を使うかを決めるための資料。対応表(data/role-tag-map.json)はまだ変えていない。
> 使ったデータ: 試行の annotations.json(UniProt 2026_04)と、UniProt のキーワードの一覧(`rest.uniprot.org/keywords/stream`、2026_04、2026-12-06 取得)。キーワードの一覧には、UniProt が決めた「キーワード ↔ GO」の対応が入っている(1,201語のうち 702語)。

## 1. 比べた3つのやり方
| | やり方 | 決める人 |
|---|---|---|
| A | **表の側を足す**: 今使っていないキーワードを、今のタグに結びつける | 対応表(今と同じ) |
| B1 | **GO を足す(UniProt の対応を使う)**: 表にあるキーワードと、UniProt が「同じ意味」とした GO を、同じタグに当てる。私の判断が入らない | UniProt |
| B2 | **GO を足す(手で選ぶ)**: GO の番号ごとに、タグを手で選んで表に足す | 私の下書き → あなたの承認 |

どれも、番号がそのまま一致したものだけを当てる(今と同じ決まり。GO の親子はたどらない)。

## 2. 結果(要約)
| | 「未分類」40件のうち、タグが付く | ほかの遺伝子への影響 |
|---|---|---|
| A | **1件**(nuoL) | なし |
| B1 | **4件**(nuoL・uspF・slr2024・slr2118) | 広すぎる GO が混ざる(下の 4章)。そのままでは使えず、外す GO を決める必要がある |
| B2 | **12件** | 新しく付くのは1件(b1653 に「酸化ストレス応答」)。b2078・sll0649 は、今と同じタグに当たるだけ |

- 40件のうち **21件は、GO が1つもない**(多くは PCC 6803 の TrEMBL の、働きの分かっていないタンパク質)。ほかに 6件は GO が場所(膜・ペリプラズム)だけ、1件(b4249)は合うタグがない GO(バイオフィルムの形成)だけ。B2 でも、これら 28件は「未分類」のまま。
- つまり「未分類」の多くは、表の作り方ではなく、**元のデータに働きの情報がない**ことによる。

## 3. 40件の一覧
- SP = Swiss-Prot、TR = TrEMBL。GO = その遺伝子の GO の数。
- A の ※: キーワード「Ubiquinone(KW-0830)」「Quinone(KW-0874)」を「電子伝達」に結びつけた場合。どちらも分類は「結合する物質(Ligand)」で、働きそのものではないため、私は勧めない。

| 遺伝子 | タンパク質名(UniProt) | | GO | A | B1 | B2 | B2 の元の GO |
|---|---|---|---|---|---|---|---|
| b4221 | Translocation and assembly module subunit TamB | SP | 6 | — | — | 輸送、外膜・構造 | protein secretion、protein localization to outer membrane |
| b3676 | Inner membrane protein YidH | SP | 2 | — | — | 酸化ストレス応答 | response to oxidative stress |
| b0786 | Inner membrane protein YbhL | SP | 3 | — | — | 輸送 | calcium channel activity |
| b3495 | Universal stress protein A | SP | 5 | — | — | ストレス応答 | response to stress |
| b0569 | Bacteriophage adsorption protein B | SP | 7 | — | — | 輸送 | protein secretion by the type II secretion system |
| b4249 | Cyclic-di-GMP-binding biofilm dispersal mediator protein | SP | 4 | — | — | — | single-species biofilm formation(合うタグがない) |
| b2278 | NADH-quinone oxidoreductase subunit L | SP | 8 | 電子伝達 ※ | 呼吸 | 呼吸、電子伝達 | respiratory electron transport chain、ATP synthesis coupled electron transport ほか |
| b0977 | Hydrogenase-1 operon protein HyaF | SP | 0 | — | — | — | GO なし |
| b4670 | Uncharacterized protein YjeV | SP | 0 | — | — | — | GO なし |
| b1376 | Universal stress protein F | SP | 3 | — | 線毛・付着 | 線毛・付着、運動・鞭毛 | cell adhesion、regulation of ... flagellum-dependent cell motility |
| b1351 | Protein RacC | SP | 0 | — | — | — | GO なし |
| b1431 | Uncharacterized lipoprotein YdcL | SP | 1 | — | — | — | plasma membrane(場所だけ) |
| b4504 | Uncharacterized protein YkfH | SP | 0 | — | — | — | GO なし |
| ssl0452 | Phycobilisome degradation protein NblA homolog 1 | SP | 0 | — | — | — | GO なし |
| sll0793 | UPF0060 membrane protein sll0793 | SP | 1 | — | — | — | plasma membrane(場所だけ) |
| sll1173 | Sll1173 protein | TR | 1 | — | — | 酵素(その他) | O-methyltransferase activity |
| slr0111 | Slr0111 protein | TR | 0 | — | — | — | GO なし |
| slr1724 | Slr1724 protein | TR | 0 | — | — | — | GO なし |
| slr0607 | Slr0607 protein | TR | 0 | — | — | — | GO なし |
| ssr1698 | Ssr1698 protein | TR | 0 | — | — | — | GO なし |
| slr1406 | Slr1406 protein | TR | 1 | — | — | — | periplasmic space(場所だけ) |
| ssr1499 | Ssr1499 protein | TR | 0 | — | — | — | GO なし |
| slr0686 | Slr0686 protein | TR | 1 | — | — | — | membrane(場所だけ) |
| slr2003 | Slr2003 protein | TR | 0 | — | — | — | GO なし |
| slr2128 | Slr2128 protein | TR | 0 | — | — | — | GO なし |
| slr2004 | Slr2004 protein | TR | 1 | — | — | — | periplasmic space(場所だけ) |
| slr2024 | CheY subfamily | TR | 2 | — | 二成分制御系 | 二成分制御系 | phosphorelay signal transduction system |
| slr1658 | Slr1658 protein | TR | 0 | — | — | — | GO なし |
| slr1818 | Slr1818 protein | TR | 0 | — | — | — | GO なし |
| sll0069 | Sll0069 protein | TR | 0 | — | — | — | GO なし |
| slr2038 | Slr2038 protein | TR | 0 | — | — | — | GO なし |
| slr1074 | Slr1074 protein | TR | 0 | — | — | — | GO なし |
| slr2118 | Slr2118 protein | TR | 2 | — | 外膜・構造 | 外膜・構造 | lipopolysaccharide biosynthetic process |
| sll0623 | Sll0623 protein | TR | 0 | — | — | — | GO なし |
| slr0878 | Slr0878 protein | TR | 1 | — | — | タンパク質分解 | metalloendopeptidase activity |
| sll1606 | Sll1606 protein | TR | 3 | — | — | 細胞壁 | Gram-negative-bacterium-type cell wall biogenesis、peptidoglycan metabolic process |
| slr6065 | Slr6006 protein | TR | 1 | — | — | — | plasma membrane(場所だけ) |
| sll8035 | Sll8035 protein | TR | 0 | — | — | — | GO なし |
| slr7054 | Uncharacterized protein | TR | 0 | — | — | — | GO なし |
| sll6069 | Sll6010 protein | TR | 0 | — | — | — | GO なし |
## 4. B1 で混ざる、広すぎる GO
UniProt の「キーワード ↔ GO」の対応には、キーワードより広い GO が入っていることがある。そのまま使うと、次のように、合わないタグが付く。

| GO | 対応の元のキーワード → タグ | 起きること |
|---|---|---|
| GO:0003677 DNA binding | DNA invertase → 組換え | DNA に結合するだけのタンパク質(転写制御の因子、DNA ポリメラーゼ、クリプトクロム sll1629 など)に「組換え」が付く |
| GO:0006355 regulation of DNA-templated transcription | Sigma factor → 転写 | 転写制御の因子に「転写」が付く(今の「転写制御があれば転写を付けない」決まりと逆になる) |
| GO:0016740 transferase activity | Transferase → 酵素(その他) | 予備のタグなので、ほかが当たれば出ない(害は小さい) |

B1 を使う場合は、こうした GO を外す一覧を作り、承認してもらう必要がある。

## 5. 5.5b(残り約 7,150 項目)に広げたときの違い
- A: 対応表の手間は小さい。効果も小さい(試行では1件)。
- B1: 表の手間は小さい(UniProt の対応から機械で作れる。外す GO の一覧だけ手で決める)。効果は中くらい(試行では4件)。
- B2: 効果は大きい(試行では12件)。ただし、全遺伝子では GO の種類が数千になる見込みで、手で選ぶ表が大きくなる。現実的には「多くの遺伝子に出てくる GO から順に、上位 数百を手で選ぶ」形になる。
- B1 と B2 は組み合わせられる(B1 を土台に、足りない GO を B2 で足す)。

## 6. 私の勧め
**B1 + B2 の組み合わせ**(UniProt の対応を土台にし、広すぎる GO を外し、よく出る GO を手で足す)。理由:
- A では、ほとんど増えない。
- B1 だけでは、試行の 40件のうち 4件しか増えない。
- B2 の手の判断を、UniProt の対応で減らせる。

ただし、どのやり方でも「未分類」は残る(試行では B2 でも 28件)。パネルの説明(「役割を示すキーワードがありません(働きが分かっていないとは限りません)」)は、GO を使うなら「キーワードや GO がありません」に直す必要がある。

## 7. 決めてほしいこと
1. A・B1・B2・B1+B2 のどれにするか(または使わない)。
2. B を使う場合: 出典とライセンスの欄の GO の説明は今のままでよいか(今も「役割タグの元のひとつ」と書いてある)。

## 8. 決定(2026-12-06、ユーザー)
- 今は役割タグに GO を使わない。A もやらない。対応表は 5.5a で承認した第1版のまま。
- 理由: `role_tags` は `keywords`・`go_ids` から作る派生の項目なので、5.5b で `go_ids` を全部入れたあとに表を変えて、`role_tags` だけ作り直せる(取り直しは要らない)。手で選ぶ GO は、全遺伝子の出現頻度を見てから選ぶ(試行100件では根拠が弱い)。
- 5.5b のあとに、B1 の土台 + 広すぎる GO の除外一覧 + 頻度の高い上位 GO(50〜100個)の手選び、の形で決める(SPEC.md 10章 Q-24)。5.5b の完了報告に資料 (1)〜(3) を付け、GO から付けたタグの印の案(`derived_from`)も出す。
- 出典とライセンスの欄は今のまま。GO を実際に使い始めるときに見直す。
