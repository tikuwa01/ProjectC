# タスク5.5b 全遺伝子の詳細(残り 8,258件)の報告(2026-12-06)

> 手で書いた記録(各バッチの report.md は build が作るもの。こちらは作り直されない)。数は `data/annotations/full-5.5b.*/` の annotations.json から数えた。

## 1. 件数
| 株 | Swiss-Prot | TrEMBL | UniProt なし | 計 | 日本語の要約 |
|---|---|---|---|---|---|
| MG1655 | 4,208 | 0 | 371 | 4,579 | 3,038 |
| PCC 6803(プラスミドを含む) | 1,067 | 1,877 | 735 | 3,679 | 834(Swiss-Prot 790・TrEMBL 44) |
| 計 | 5,275 | 1,877 | 1,106 | **8,258** | **3,872** |

- バッチ: `full-5.5b.01`〜`42`(200件ずつ、42 は 58件)。42 バッチすべてで `check` が「問題なし」。
- 項目: 5.5b で 59,770。試行の入れ直し(737)と合わせ、本番に入れたあとは **遺伝子 8,358・項目 60,507** になる見込み。
  - 方法の内訳(試行を含む全体): verbatim 49,349 / mapped(役割タグ)7,242 / auto_summary 3,916。
  - flagged: 0件。
- 項目が0個の遺伝子: 127件(すべて MG1655。偽遺伝子 126件と RNA の遺伝子 1件。下の 2章)。パネルは「詳細はまだありません。」。

## 2. NCBI のデータ(取り直していない)
- data/generated(MG1655 は **2026-12-03**、PCC 6803 の5本は **2026-12-04** に取得)だけで、8,258件すべての位置がそろった。足りない遺伝子は 0件。
  - 取得日: ユーザーの言う「12-03」は MG1655 の日付。PCC 6803 は 1日あと。
- 産物名がなかったもの 389件:
  - RNA の遺伝子 262件(tRNA 125・ncRNA 109・rRNA 27・tmRNA 1)は、取得スクリプトの読み方を直し、手元の GenBank(同じ取得日)から産物名を入れた(NCBI への問い合わせ 0回)。
  - 残る 127件(偽遺伝子 126件・RNA の遺伝子 1件)は、手元のファイルにも産物名がない。項目0個で入る。
- この直しで、試行の4件(b3798・b4841・b3970・b0664)にも product_ncbi が付いた(試行は 733 → 737 項目。SQL の最初で入れ直す)。

## 3. UniProt
- 7,128 項目、83回の問い合わせ、88 秒。リリースはすべて 2026_04。

## 4. 日本語の要約
- 書き方: バッチごとに、新しく起こした別の Claude(Agent)が、そのバッチの原文(function_en)と書き方の決まりだけを見て書いた。そのあと自動の確認(原文にない英字・数字の語、長さ、文の数)を通した。
- かかった時間: Agent 1つが 3バッチ(約 150件)を約 4〜5 分。途中で利用の上限に当たって一度止まり、上限が戻ってから続けた。
- Agent が「原文どおりか自信がない」とした項目: **319件**(各バッチの summaries_ja.json の notes)。主な理由:
  - 原文が複合体・系全体の説明で、このタンパク質の役割を書いていない(NDH-1、光化学系II、PTS など)。
  - 200字に収めるため、一覧や例外を省いた。
  - 原文に「tRNAs」「PPIases」「ACPs」のような複数形の略語しかなく、一語として写せないので、日本語で言い換えた(「転移リボ核酸」など)。
- 原文の側の気になる点(要約は原文に沿わせ、notes に残した):
  - b2168: 原文の「fructose-l-phosphate」(1 が l になっている)。
  - slr0054: 原文の「sn-l,2」。立体の表記は要約から外した。
  - sll0601: 原文の文が崩れている。「a-KGM」の部分は要約から外した。
  - slr0355: 「DAN」と化学名の対応が合わない。略語だけを使った。
  - slr0092: 原文がブドウ球菌の色素の説明になっている。
  - sll1663: 原文が真核生物の eIF-5A の説明。
  - slr1046(TatA か TatB)・slr1136(サブユニット I か II): 原文がどちらとも書いている。
- 主の作業(Claude Code)が直したもの: b0555(原文の「E.coli and S.typhi」を、Agent が「大腸菌など」と広げていた → 「大腸菌と S.typhi」)。

## 5. 抜き取り
- 各バッチの要約の 5%(切り上げ、種 20261207)、**214件**。要約を書いた Agent とは別の Claude(Agent)が、原文と要約だけを見て読み比べた。
- 結果: ok 211 / overstated 3 / wrong 0。3件は直した(`fixed: true`。直した文は読み比べ直していないので check は unchecked のまま):
  - b2261: 条件(N-アセチル-S-メチオニンを基質としたとき)を落としていた。
  - b2990: 「Involved in」を「合成を担う」と強めていた → 「合成に関わる」。
  - sll0257: 「seems to」「possibly」を弱めずに書いていた → 「とみられ」「可能性がある」。
- 本番の spot_checked は、試行の4件と合わせて 215件になる。

## 6. Supabase に入れる SQL
- `data/annotations/sql/full-5.5b/`: **91 ファイル(各 200,000 バイト以下、最小 122 KB)、合計 17.9 MB** と manifest.json。
  - 作り方: `npm run annotations -- sql --batch full-5.5b --max-bytes 200000 --before-ref 6c2c8d1`。
  - 遺伝子1つずつ詰めるので、ファイルの余りが小さい(バッチの切れ目でも同じファイルに入る)。
  - 1本目で試行(pilot-5.5a)を入れ直す(product_ncbi が付いた4件の分)。
  - 期待件数は、本番の今の中身(コミット 6c2c8d1 の試行、100/733。全列一致を確かめたもの)から順に流した場合の累計。
- PGlite での予行(この環境):
  - 試行の 100/733 を入れた状態から 1→91 を流し、91 回の確かめ表がすべて manifest と一致。最後は 8,358 / 60,507。1.8 秒。
  - 全部をもう一度流しても、どの回も 8,358 / 60,507。
  - 途中の1本(046)だけ、最初の1本だけを流し直しても変わらない。
- 上限を変えるとき: 私が `--max-bytes` を変えて作り直し、push する(古い部品は消してから書く)。

## 7. Q-24 の資料(GO を役割タグに使うか)
### (1) 未分類の数
- 5.5b で役割タグが付く遺伝子(UniProt がある 7,152件)のうち、**未分類は 2,593件(36%)**。
  - MG1655 Swiss-Prot 1,021 / 4,208、PCC 6803 Swiss-Prot 141 / 1,067、PCC 6803 TrEMBL 1,431 / 1,877。
- 未分類 2,593件の GO:
  - GO が0個: **1,380件**
  - GO が場所(cellular component)だけ: **305件**
  - ほかの GO(働き・過程)がある: 908件。このうち B1(UniProt のキーワード ↔ GO の対応)で何かタグが付くのは 298件。
- このほか、予備のタグ(「酵素(その他)」「DNA・RNA結合(その他)」)だけの遺伝子が 1,037件。
- 5.5b に出てくる GO は 4,123種類。

### (2) GO の出現頻度の上位100
- 「今のタグが付いている割合」は、その GO をもつ遺伝子のうち、未分類でないものの割合。「B1 の対応」は、UniProt のキーワード ↔ GO の対応で付くタグ(— は対応なし)。

| 順 | GO | 名前 | 遺伝子数 | うち未分類 | 今のタグが付いている割合 | 今いちばん多いタグ | B1 の対応 |
|---|---|---|---|---|---|---|---|
| 1 | GO:0005886 | plasma membrane(場所) | 1463 | 398 | 73% | 輸送(661)・酵素(その他)(99) | — |
| 2 | GO:0005829 | cytosol(場所) | 1259 | 137 | 89% | 酵素(その他)(279)・転写制御(125) | — |
| 3 | GO:0005737 | cytoplasm(場所) | 909 | 69 | 92% | 酵素(その他)(176)・リボソーム(73) | — |
| 4 | GO:0016020 | membrane(場所) | 562 | 93 | 83% | 輸送(291)・酵素(その他)(67) | — |
| 5 | GO:0005524 | ATP binding(働き) | 520 | 47 | 91% | 輸送(127)・酵素(その他)(67) | — |
| 6 | GO:0042802 | identical protein binding(働き) | 470 | 29 | 94% | 酵素(その他)(118)・転写制御(42) | — |
| 7 | GO:0003677 | DNA binding(働き) | 370 | 42 | 89% | 転写制御(136)・組換え(79) | DNA・RNA結合(その他)・組換え |
| 8 | GO:0006355 | regulation of DNA-templated transcription(過程) | 319 | 34 | 89% | 転写制御(246)・二成分制御系(43) | 転写 |
| 9 | GO:0042803 | protein homodimerization activity(働き) | 313 | 15 | 95% | 酵素(その他)(82)・転写制御(29) | — |
| 10 | GO:0000287 | magnesium ion binding(働き) | 249 | 7 | 97% | 酵素(その他)(80)・補酵素・ビタミン合成(27) | — |
| 11 | GO:0030288 | outer membrane-bounded periplasmic space(場所) | 242 | 66 | 73% | 輸送(65)・酵素(その他)(31) | — |
| 12 | GO:0016887 | ATP hydrolysis activity(働き) | 239 | 34 | 86% | 輸送(119)・DNA修復(21) | — |
| 13 | GO:0008270 | zinc ion binding(働き) | 220 | 21 | 90% | 酵素(その他)(56)・タンパク質分解(21) | — |
| 14 | GO:0003700 | DNA-binding transcription factor activity(働き) | 206 | 3 | 99% | 転写制御(197)・二成分制御系(14) | — |
| 15 | GO:0006974 | DNA damage response(過程) | 206 | 41 | 80% | 酵素(その他)(42)・輸送(35) | DNA修復 |
| 16 | GO:0022857 | transmembrane transporter activity(働き) | 159 | 22 | 86% | 輸送(133)・抗生物質耐性(9) | — |
| 17 | GO:0055052 | ATP-binding cassette (ABC) transporter complex, substrate-binding subunit-containing(場所) | 145 | 2 | 99% | 輸送(143)・運動・鞭毛(3) | — |
| 18 | GO:0000976 | transcription cis-regulatory region binding(働き) | 135 | 1 | 99% | 転写制御(126)・二成分制御系(30) | — |
| 19 | GO:0009279 | cell outer membrane(場所) | 134 | 24 | 82% | 外膜・構造(99)・輸送(46) | — |
| 20 | GO:0046872 | metal ion binding(働き) | 126 | 11 | 91% | 酵素(その他)(46)・タンパク質分解(10) | — |
| 21 | GO:0051539 | 4 iron, 4 sulfur cluster binding(働き) | 120 | 18 | 85% | 酵素(その他)(37)・輸送(20) | — |
| 22 | GO:0042597 | periplasmic space(場所) | 117 | 23 | 80% | 輸送(37)・酵素(その他)(18) | — |
| 23 | GO:0045892 | negative regulation of DNA-templated transcription(過程) | 111 | 2 | 98% | 転写制御(103)・ストレス応答(8) | — |
| 24 | GO:0031676 | plasma membrane-derived thylakoid membrane(場所) | 111 | 0 | 100% | 光合成(111)・輸送(48) | — |
| 25 | GO:0003735 | structural constituent of ribosome(働き) | 104 | 0 | 100% | リボソーム(103)・転写制御(8) | — |
| 26 | GO:0055085 | transmembrane transport(過程) | 101 | 15 | 85% | 輸送(81)・外膜・構造(6) | — |
| 27 | GO:0016491 | oxidoreductase activity(働き) | 101 | 22 | 78% | 酵素(その他)(43)・輸送(11) | 酵素(その他) |
| 28 | GO:0006508 | proteolysis(過程) | 98 | 12 | 88% | タンパク質分解(77)・ストレス応答(8) | タンパク質分解 |
| 29 | GO:0009055 | electron transfer activity(働き) | 98 | 3 | 97% | 輸送(76)・電子伝達(76) | — |
| 30 | GO:0003723 | RNA binding(働き) | 96 | 4 | 96% | RNAの加工(30)・DNA・RNA結合(その他)(18) | DNA・RNA結合(その他) |
| 31 | GO:0032993 | protein-DNA complex(場所) | 91 | 1 | 99% | 転写制御(81)・二成分制御系(35) | — |
| 32 | GO:0006412 | translation(過程) | 88 | 1 | 99% | リボソーム(76)・翻訳(11) | 翻訳 |
| 33 | GO:0045893 | positive regulation of DNA-templated transcription(過程) | 86 | 0 | 100% | 転写制御(79)・二成分制御系(17) | — |
| 34 | GO:0000160 | phosphorelay signal transduction system(過程) | 86 | 15 | 83% | 二成分制御系(59)・転写制御(27) | 二成分制御系 |
| 35 | GO:0006351 | DNA-templated transcription(過程) | 83 | 1 | 99% | 転写制御(73)・転写(6) | — |
| 36 | GO:0005506 | iron ion binding(働き) | 83 | 16 | 81% | 輸送(25)・電子伝達(21) | — |
| 37 | GO:0032991 | protein-containing complex(場所) | 82 | 6 | 93% | 酵素(その他)(31)・ヌクレオチド合成(7) | — |
| 38 | GO:0003676 | nucleic acid binding(働き) | 79 | 12 | 85% | 組換え(18)・酵素(その他)(14) | — |
| 39 | GO:0043190 | ATP-binding cassette (ABC) transporter complex(場所) | 77 | 7 | 91% | 輸送(70)・DNA修復(1) | — |
| 40 | GO:0005975 | carbohydrate metabolic process(過程) | 76 | 11 | 86% | 糖代謝(32)・酵素(その他)(23) | — |
| 41 | GO:0006313 | DNA transposition(過程) | 75 | 16 | 79% | 組換え(59)・細胞分裂(2) | — |
| 42 | GO:0000155 | phosphorelay sensor kinase activity(働き) | 74 | 1 | 99% | 二成分制御系(72)・窒素代謝(3) | — |
| 43 | GO:0030170 | pyridoxal phosphate binding(働き) | 73 | 4 | 95% | 酵素(その他)(28)・アミノ酸合成(20) | — |
| 44 | GO:0030145 | manganese ion binding(働き) | 67 | 0 | 100% | 酵素(その他)(29)・糖代謝(9) | — |
| 45 | GO:0019843 | rRNA binding(働き) | 67 | 1 | 99% | リボソーム(56)・翻訳(10) | — |
| 46 | GO:0004803 | transposase activity(働き) | 65 | 16 | 75% | 組換え(49) | — |
| 47 | GO:0009061 | anaerobic respiration(過程) | 65 | 4 | 94% | 輸送(28)・酵素(その他)(28) | — |
| 48 | GO:0043565 | sequence-specific DNA binding(働き) | 64 | 6 | 91% | 転写制御(44)・毒素-抗毒素(6) | — |
| 49 | GO:0046677 | response to antibiotic(過程) | 64 | 8 | 88% | 抗生物質耐性(26)・輸送(22) | 抗生物質耐性 |
| 50 | GO:0000987 | cis-regulatory region sequence-specific DNA binding(働き) | 60 | 0 | 100% | 転写制御(60)・二成分制御系(12) | — |
| 51 | GO:0009408 | response to heat(過程) | 59 | 5 | 92% | ストレス応答(24)・シャペロン(17) | — |
| 52 | GO:0051287 | NAD binding(働き) | 59 | 3 | 95% | 酵素(その他)(24)・アミノ酸合成(11) | — |
| 53 | GO:0050660 | flavin adenine dinucleotide binding(働き) | 59 | 8 | 86% | 酵素(その他)(20)・輸送(11) | — |
| 54 | GO:0005525 | GTP binding(働き) | 59 | 14 | 76% | 翻訳(11)・酵素(その他)(9) | — |
| 55 | GO:0009252 | peptidoglycan biosynthetic process(過程) | 57 | 0 | 100% | 細胞壁(51)・細胞分裂(22) | 細胞壁 |
| 56 | GO:0000049 | tRNA binding(働き) | 56 | 1 | 98% | RNAの加工(20)・翻訳(16) | — |
| 57 | GO:0009401 | phosphoenolpyruvate-dependent sugar phosphotransferase system(過程) | 56 | 2 | 96% | 輸送(51)・酵素(その他)(3) | 輸送 |
| 58 | GO:0006310 | DNA recombination(過程) | 55 | 1 | 98% | 組換え(44)・DNA修復(14) | 組換え |
| 59 | GO:0020037 | heme binding(働き) | 55 | 6 | 89% | 輸送(33)・電子伝達(28) | — |
| 60 | GO:0044010 | single-species biofilm formation(過程) | 54 | 15 | 72% | 転写制御(18)・毒素-抗毒素(17) | — |
| 61 | GO:0002181 | cytoplasmic translation(過程) | 53 | 0 | 100% | リボソーム(53)・転写制御(7) | — |
| 62 | GO:0006979 | response to oxidative stress(過程) | 53 | 13 | 75% | 酵素(その他)(12)・ストレス応答(7) | — |
| 63 | GO:0043709 | cell adhesion involved in single-species biofilm formation(過程) | 53 | 13 | 75% | 線毛・付着(25)・酵素(その他)(11) | — |
| 64 | GO:0022625 | cytosolic large ribosomal subunit(場所) | 53 | 0 | 100% | リボソーム(53)・抗生物質耐性(3) | — |
| 65 | GO:0000156 | phosphorelay response regulator activity(働き) | 52 | 9 | 83% | 二成分制御系(37)・転写制御(35) | — |
| 66 | GO:0006281 | DNA repair(過程) | 51 | 5 | 90% | DNA修復(30)・組換え(11) | DNA修復 |
| 67 | GO:0051289 | protein homotetramerization(過程) | 49 | 0 | 100% | 酵素(その他)(22)・糖代謝(6) | — |
| 68 | GO:0051537 | 2 iron, 2 sulfur cluster binding(働き) | 47 | 17 | 64% | 輸送(12)・電子伝達(12) | — |
| 69 | GO:0015979 | photosynthesis(過程) | 47 | 2 | 96% | 光合成(43)・光捕集・色素(14) | 光合成 |
| 70 | GO:0006457 | protein folding(過程) | 46 | 2 | 96% | シャペロン(42)・ストレス応答(13) | — |
| 71 | GO:0010181 | FMN binding(働き) | 46 | 3 | 93% | 酵素(その他)(21)・輸送(13) | — |
| 72 | GO:0007165 | signal transduction(過程) | 46 | 8 | 83% | 二成分制御系(22)・運動・鞭毛(7) | — |
| 73 | GO:0019645 | anaerobic electron transport chain(過程) | 45 | 2 | 96% | 輸送(24)・電子伝達(24) | — |
| 74 | GO:1902495 | transmembrane transporter complex(場所) | 44 | 1 | 98% | 輸送(43)・外膜・構造(8) | — |
| 75 | GO:0001216 | DNA-binding transcription activator activity(働き) | 43 | 0 | 100% | 転写制御(40)・二成分制御系(13) | — |
| 76 | GO:0051301 | cell division(過程) | 43 | 1 | 98% | 細胞分裂(32)・細胞壁(14) | 細胞分裂 |
| 77 | GO:0003924 | GTPase activity(働き) | 43 | 3 | 93% | 酵素(その他)(15)・翻訳(11) | — |
| 78 | GO:0009314 | response to radiation(過程) | 43 | 5 | 88% | DNA修復(11)・DNA複製(6) | — |
| 79 | GO:0050661 | NADP binding(働き) | 42 | 2 | 95% | アミノ酸合成(15)・糖代謝(8) | — |
| 80 | GO:0016787 | hydrolase activity(働き) | 41 | 9 | 78% | 酵素(その他)(20)・補酵素・ビタミン合成(2) | 酵素(その他) |
| 81 | GO:0009103 | lipopolysaccharide biosynthetic process(過程) | 40 | 7 | 82% | 外膜・構造(27)・脂質代謝(9) | 外膜・構造 |
| 82 | GO:0006935 | chemotaxis(過程) | 40 | 5 | 88% | 運動・鞭毛(34)・輸送(8) | 運動・鞭毛 |
| 83 | GO:0051604 | protein maturation(過程) | 39 | 18 | 54% | シャペロン(7)・酵素(その他)(7) | — |
| 84 | GO:0009432 | SOS response(過程) | 38 | 2 | 95% | DNA修復(28)・DNA複製(8) | DNA修復 |
| 85 | GO:0006260 | DNA replication(過程) | 37 | 1 | 97% | DNA複製(27)・DNA修復(8) | DNA複製 |
| 86 | GO:0071949 | FAD binding(働き) | 37 | 6 | 84% | 酵素(その他)(17)・補酵素・ビタミン合成(3) | — |
| 87 | GO:0006950 | response to stress(過程) | 37 | 12 | 68% | ストレス応答(12)・転写制御(7) | — |
| 88 | GO:0043093 | FtsZ-dependent cytokinesis(過程) | 36 | 6 | 83% | 細胞分裂(21)・細胞壁(9) | — |
| 89 | GO:0006099 | tricarboxylic acid cycle(過程) | 36 | 2 | 94% | エネルギー代謝(25)・酵素(その他)(7) | エネルギー代謝 |
| 90 | GO:0009289 | pilus(場所) | 36 | 9 | 75% | 線毛・付着(27) | — |
| 91 | GO:0007155 | cell adhesion(過程) | 35 | 9 | 74% | 線毛・付着(24)・輸送(9) | 線毛・付着 |
| 92 | GO:0016791 | phosphatase activity(働き) | 34 | 3 | 91% | 酵素(その他)(21)・糖代謝(4) | — |
| 93 | GO:0032153 | cell division site(場所) | 34 | 1 | 97% | 細胞分裂(28)・細胞壁(4) | — |
| 94 | GO:0004222 | metalloendopeptidase activity(働き) | 34 | 5 | 85% | タンパク質分解(24)・光合成(4) | — |
| 95 | GO:0051536 | iron-sulfur cluster binding(働き) | 34 | 7 | 79% | 酵素(その他)(9)・輸送(7) | — |
| 96 | GO:0071973 | bacterial-type flagellum-dependent cell motility(過程) | 34 | 1 | 97% | 運動・鞭毛(28)・輸送(7) | — |
| 97 | GO:0044183 | protein folding chaperone(働き) | 33 | 1 | 97% | シャペロン(31)・ストレス応答(12) | — |
| 98 | GO:0001217 | DNA-binding transcription repressor activity(働き) | 33 | 0 | 100% | 転写制御(28)・毒素-抗毒素(4) | — |
| 99 | GO:0043022 | ribosome binding(働き) | 33 | 4 | 88% | 翻訳(16)・リボソーム(8) | — |
| 100 | GO:0097216 | guanosine tetraphosphate binding(働き) | 33 | 2 | 94% | ヌクレオチド合成(8)・酵素(その他)(7) | — |

### (3) B1 で広すぎる GO の候補
- B1 で付くタグと、その GO をもつ遺伝子に今付いているタグの一致率が 50% 未満で、遺伝子が10件以上のもの(19件)。B1 を使うなら、ここから外す一覧を選ぶ。
- B1 をそのまま使うと、1,403件にタグが増える(うち未分類から抜けるのは 298件)。増える分の多くは下の上位の数件による。

| GO | 名前 | B1 で付くタグ | 遺伝子数 | 今そのタグがある | B1 で新しく付く | 一致率 |
|---|---|---|---|---|---|---|
| GO:0003677 | DNA binding | DNA・RNA結合(その他) | 370 | 15 | 355 | 4% |
| GO:0006355 | regulation of DNA-templated transcription | 転写 | 319 | 10 | 309 | 3% |
| GO:0003677 | DNA binding | 組換え | 370 | 79 | 291 | 21% |
| GO:0006974 | DNA damage response | DNA修復 | 206 | 20 | 186 | 10% |
| GO:0003723 | RNA binding | DNA・RNA結合(その他) | 96 | 18 | 78 | 19% |
| GO:0006412 | translation | 翻訳 | 88 | 11 | 77 | 12% |
| GO:0016491 | oxidoreductase activity | 酵素(その他) | 101 | 43 | 58 | 43% |
| GO:0046677 | response to antibiotic | 抗生物質耐性 | 64 | 26 | 38 | 41% |
| GO:0022904 | respiratory electron transport chain | 呼吸 | 26 | 2 | 24 | 8% |
| GO:0008168 | methyltransferase activity | 酵素(その他) | 30 | 8 | 22 | 27% |
| GO:0016787 | hydrolase activity | 酵素(その他) | 41 | 20 | 21 | 49% |
| GO:0009636 | response to toxic substance | その他の代謝 | 20 | 1 | 19 | 5% |
| GO:0007059 | chromosome segregation | 細胞分裂 | 27 | 10 | 17 | 37% |
| GO:0016740 | transferase activity | 酵素(その他) | 22 | 7 | 15 | 32% |
| GO:0071555 | cell wall organization | 細胞壁 | 27 | 13 | 14 | 48% |
| GO:0016301 | kinase activity | 酵素(その他) | 23 | 9 | 14 | 39% |
| GO:0016779 | nucleotidyltransferase activity | 酵素(その他) | 15 | 2 | 13 | 13% |
| GO:0016746 | acyltransferase activity | 酵素(その他) | 12 | 5 | 7 | 42% |
| GO:0042128 | nitrate assimilation | 窒素代謝 | 10 | 4 | 6 | 40% |

- 特に、上の3つ(DNA binding・regulation of DNA-templated transcription)は試行でも見えたもの(go-comparison.md 4章)。これだけで 900件以上に合わないタグが付く。

### GO から付けたタグの印の案(`derived_from`)
- 今: `role_tags` の項目は1つで、`derived_from` は `keywords,go_ids`。どのタグが GO から来たかは区別できない。
- 案: GO から付けるタグは、別の項目 `role_tags_go`(`method: mapped`、`derived_from: go_ids`)に入れる。`role_tags` は `derived_from: keywords` にする。
  - パネル: `role_tags_go` のタグは、小さく「GO から」の印を付けて並べる。
  - 絞り込み(F-05): 両方の項目のタグを使う(印のあるなしで変えない)。
  - データベースの形は変えなくてよい(項目が1つ増えるだけ)。Q-24 を決めたら、SQL を作り直して入れ直す。
- 代わりの案: `role_tags` の値を `[{tag, from: "keywords"|"go"}]` にする。項目は増えないが、アプリと絞り込みの読み方が変わる。

## 8. 本番に入れたあとの確認(2026-12-06)
- ユーザー(ブラウザの Claude)が SQL Editor で 001→091 を流した(86d1de8 の部品)。
  - manifest.json と 91本の SHA-256・バイト数(計 17,879,071)が一致。
  - 毎回の確かめ表が manifest の expected と一致。最後は 8,358 / 60,507。上限 200 KB のまま入った。
- この環境から公開用のキーで:
  - `npm run test:rls`: 99件すべて合格(43 バッチの遺伝子・項目が読める、表全体の件数が manifest の totals と同じ、書き込みは 401)。
  - 全件の突き合わせ: 本番の `gene_annotations` 8,358行と `gene_annotation_fields` 60,507行を、annotations.json(43 バッチ)と全部の列で比べ、**違い 0**。check の内訳は unchecked 60,292 / spot_checked 215。
- product_ncbi が 8,230件(遺伝子 8,358 − 127 = 8,231 と1件違う)わけ: 産物名のない遺伝子は、5.5b の 127件に加え、試行の b0691(ybfG、偽遺伝子。試行のときから項目0個)がある。8,358 − 128 = 8,230 で合っている。

## 9. Q-24 の案(2026-12-06。ユーザーが下の直しをつけて承認、SPEC.md 7章)
- 承認のときの直し:
  1. 未分類の説明は「UniProt に、タグにできるキーワードや GO がありません(働きが分かっていないとは限りません)」(9.4 の案から変更)。
  2. 「GO から」の印は、ツールチップだけにせず、タグの並びの近くに1行の説明も出す。
  3. SQL は 91本を作り直さず、`role_tags` と `role_tags_go` の項目だけを消して入れ直す小さい部品にする(何度流しても同じ。manifest に SHA-256 と期待件数。項目の累計は 330 増える見込み)。
  4. 実装のとき「出典とライセンス」の欄を見直す。
  5. 流す前に、未分類のまま残る数と、新しくタグが付く遺伝子の例(タグごとに5件ほど)を出す。

方針(ユーザー): GO は穴埋めにだけ使う。土台は B1(UniProt のキーワード ↔ GO の対応)。外す GO は意味で選ぶ。GO から付けたタグは別の項目 `role_tags_go`(method: mapped、derived_from: go_ids)。`role_tags` は derived_from: keywords にする。パネルでは「GO から」の印。絞り込み(F-05)は両方のタグを使う。B2 は今回はやらない。

### 9.1 7章 (3) の19件: 残す / 外す
- B1 の対応は、キーワード → GO の組でできている。外すのは「その GO をそのタグに当てる」組だけ(同じ GO を別のタグに当てる組は、別に判断する)。

| GO | 名前 | タグ | 元のキーワード | 案 | 理由(意味) |
|---|---|---|---|---|---|
| GO:0003677 | DNA binding | 組換え | KW-0230 DNA invertase | **外す** | DNA に結合するだけでは組換えではない(ユーザーの案) |
| GO:0006355 | regulation of DNA-templated transcription | 転写 | KW-0731 Sigma factor | **外す** | 転写の調節は「転写制御」の意味で、「転写」(転写の装置そのもの)ではない(ユーザーの案)。「転写制御」に当て直すのは B2 なので、今回はしない |
| GO:0009636 | response to toxic substance | その他の代謝 | KW-0216 Detoxification | **外す** | 毒への応答は、解毒の代謝とは限らない(ユーザーの案) |
| GO:0006974 | DNA damage response | DNA修復 | KW-0227 DNA damage | **外す** | DNA 損傷への応答には、修復でないもの(損傷で誘導される毒素・細胞分裂の抑制など)も入る |
| GO:0046677 | response to antibiotic | 抗生物質耐性 | KW-0046 Antibiotic resistance ほか | **外す** | 抗生物質への応答は耐性と同じではない(壊すと感受性が変わる、というだけの付け方もある) |
| GO:0003677 | DNA binding | DNA・RNA結合(その他) | KW-0238 DNA-binding | 残す | 予備のタグの意味(DNA や RNA に結合する)とそのまま合う |
| GO:0003723 | RNA binding | DNA・RNA結合(その他) | KW-0694 RNA-binding | 残す | 同上 |
| GO:0006412 | translation | 翻訳 | KW-0648 Protein biosynthesis | 残す | 意味が同じ。一致率が低いのは、リボソームのタンパク質に「リボソーム」が付いているため |
| GO:0022904 | respiratory electron transport chain | 呼吸 | KW-0679 Respiratory chain | 残す | 意味が同じ |
| GO:0007059 | chromosome segregation | 細胞分裂 | KW-0159 Chromosome partition | 残す | 表で KW-0159 を細胞分裂に入れたのと同じ考え(5.5a で承認) |
| GO:0071555 | cell wall organization | 細胞壁 | KW-0961 Cell wall biogenesis/degradation | 残す | 意味が同じ |
| GO:0042128 | nitrate assimilation | 窒素代謝 | KW-0534 Nitrate assimilation | 残す | 意味が同じ |
| GO:0016491 | oxidoreductase activity | 酵素(その他) | KW-0560 Oxidoreductase | 残す | 酵素の働き。予備のタグなので、ほかのタグが当たれば出ない |
| GO:0008168 | methyltransferase activity | 酵素(その他) | KW-0489 Methyltransferase | 残す | 同上 |
| GO:0016787 | hydrolase activity | 酵素(その他) | KW-0378 Hydrolase | 残す | 同上 |
| GO:0016740 | transferase activity | 酵素(その他) | KW-0808 Transferase | 残す | 同上 |
| GO:0016301 | kinase activity | 酵素(その他) | KW-0418 Kinase | 残す | 同上 |
| GO:0016779 | nucleotidyltransferase activity | 酵素(その他) | KW-0548 Nucleotidyltransferase | 残す | 同上 |
| GO:0016746 | acyltransferase activity | 酵素(その他) | KW-0012 Acyltransferase | 残す | 同上 |

- 外すのは5組(ユーザーの3組 + DNA damage response→DNA修復、response to antibiotic→抗生物質耐性)。
- 注意: 外した2組の元のキーワード(KW-0227 DNA damage・KW-0046 Antibiotic resistance)は、キーワードの表では今もそのタグに当たる。キーワードは UniProt の人が付けたもので、GO の応答(response to …)より狭い意味で使われているので、そのままにする案。

### 9.2 予想の件数(試行と 5.5b の UniProt がある 7,242件で数えた)
| | 未分類 | GO で付く | 付いたあとの未分類 |
|---|---|---|---|
| B1 をそのまま | 2,633 | 302 | 2,331 |
| **5組を外す(案)** | 2,633 | **229**(うち予備のタグだけ 86) | **2,404(33%)** |

- 新しく付くタグ(多い順): 酵素(その他)47、DNA・RNA結合(その他)39、輸送 24、二成分制御系 16、外膜・構造 16、タンパク質分解 12、線毛・付着 10、呼吸 10 ほか。
- 未分類のまま残る 2,404件の多くは、GO が0個(約 1,400件)か、場所だけ(約 300件)。B1 では埋まらない。

### 9.3 予備のタグだけの遺伝子を含めるか
- 予備のタグ(「酵素(その他)」「DNA・RNA結合(その他)」)だけの遺伝子: 1,050件。そのうち、GO からふつうのタグ(予備でないもの)が付くのは **101件**。
  - 例: sll0729 Modification methylase → 防御・制限修飾、b2133 D-lactate dehydrogenase → 呼吸、slr0682 Histidinol dehydrogenase homolog → アミノ酸合成、b4383 Phosphopentomutase → ヌクレオチド合成。
- **案: 含める。ただし `role_tags_go` には、ふつうのタグだけを入れる**(予備のタグは GO から足さない。`role_tags` はそのまま)。
  - 理由: 予備のタグは「ほかに当たらないときだけ」の受け皿なので、GO で具体的なタグが分かれば、それを見せる意味がある。101件と少なく、表の外し方(9.1)の影響も受けにくい。
  - 含めない場合、穴埋めは未分類の 229件だけになる。
- 穴埋めの全体: 未分類 229件 + 予備だけ 101件 = **330件**に `role_tags_go` が付く。

### 9.4 パネルの「未分類」の説明(新しい文面)
- 今: 「UniProt に、役割を示すキーワードがありません(働きが分かっていないとは限りません)」
- 案: 「**UniProt に、役割を示すキーワードや GO がありません(働きが分かっていないとは限りません)**」
  - 正確には「表に当たるキーワードや GO がない」だが、パネルでは短くする。GO を外した組(9.1)で未分類のままの遺伝子もあるので、「GO が1つもない」とは書かない。
- GO から付けたタグの印: タグの右肩に小さく「GO から」。指を置くかマウスを重ねると「UniProt の GO から付けたタグ(キーワードからではない)」。
