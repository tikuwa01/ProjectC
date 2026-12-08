# S. elongatus PCC 7942: 流す前の報告(2026-12-08)

計画は docs/SYNECHOCOCCUS7942_PLAN.md(2026-12-08 ユーザーの回答で決定)。SQL はまだ流していない。数はすべて、コミット済みのファイルから数えた値。

## 0. 取得の数の照合(計画Bの1章と同じか)
| 項目 | 計画Bの1章 | 今回の取得(data/generated/synechococcus-pcc7942.report.md) |
|---|---|---|
| 遺伝子 | 2,776(染色体 2,721・pANL 55) | 2,776(2,721・55) |
| UniProt と照合済み | 2,620 | 2,620(2,572・48) |
| 対応なし | 156 | 156(149・7) |
| 照合に失敗 | 0 | 0 |
| 名前 | NCBI 704 + UniProt 171 = 875 | 同じ(UniProt から 171。例: kaiA・rpaA・cbbL・cbbS・argG・tatA) |

すべて同じ。UniProt の版は 2026_04、NCBI の更新日は 2026-04-16(染色体)。

## 1. 流す順番

| 順 | ファイル | 中身 | 流したあとの件数(遺伝子 / 項目) |
|---|---|---|---|
| 1 | `supabase/migrations/20261208200000_add_synechococcus_pcc7942_replicons.sql` | replicons に **2行**(`synechococcus-pcc7942:chr` 2,695,903 bp・`synechococcus-pcc7942:pANL` 46,366 bp)。最後の select で2行が返る | (詳細の表は変わらない)15,748 / 110,721 |
| 2 | `data/annotations/sql/basic-synechococcus-pcc7942/001.sql` 〜 `026.sql`(26本、計 5.08 MB、1本 200 KB 以下) | PCC 7942 の 2,776 遺伝子の詳細(名前・UniProt・役割タグ) | 026 のあと **18,524 / 129,284**(各ファイルの期待値は manifest.json) |

- **retag の SQL はない**(対応表は第3版 `2026-12-08-v3` のまま。ほかの4株のタグは変わらない。public/tags のほかの株のファイルも変わっていない)。
- 手元の Postgres 16(黄色ブドウ球菌まで流し終えた表 15,748 / 110,721 の写し)で確かめた。
  - **migration の前に 001 を流すと、外部キー(replicons)で止まる**。順番を守る必要がある。
  - migration → 001〜026 で、どのファイルのあとも件数が manifest の期待値と一致。続けて 001〜026 をもう一度流しても 18,524 / 129,284 のまま(何度流しても同じ)。
  - 表の全 129,284 行が、annotations.json と1つ残らず一致(表にだけある行 0)。
- SHA-256 などは manifest.json にある。

## 2. 未分類の数

| 株 | 未分類(流したあと) | 全遺伝子 |
|---|---|---|
| **S. elongatus PCC 7942** | **1,212(43.7%)**: UniProt の対応なし(tRNA・rRNA などの RNA 遺伝子・偽遺伝子・古い番号のない遺伝子)156、UniProt あり 1,056(うち GO もないもの 796、GO はあるがタグに当たらないもの 260)。計画の見積もり(1,212)と同じ | 2,776 |
| 大腸菌 MG1655 | 1,253(変わらない) | |
| PCC 6803 | 2,106(変わらない) | |
| 枯草菌 168 | 1,625(変わらない) | |
| 黄色ブドウ球菌 NCTC 8325 | 1,187(変わらない) | |

## 3. PCC 7942 のタグごとの数と例

47 タグ(未分類を含む)。「うち GO から」は `role_tags_go`(GO の穴埋め、パネルでは「GO から」の札)で付いた数。例は遺伝子名のある遺伝子を優先し、タンパク質名は UniProt のもの。

| タグ | 遺伝子数 | うち GO から | 例(遺伝子名: UniProt のタンパク質名) |
|---|---|---|---|
| DNA複製 | 21 | 6 | dnaN: Beta sliding clamp / polA: DNA polymerase I / ligA: DNA ligase |
| DNA修復 | 43 | 9 | polA: DNA polymerase I / ligA: DNA ligase / recA: Protein RecA |
| 組換え | 18 | 3 | recA: Protein RecA / recJ: Exonuclease RecJ / ruvC: Crossover junction endodeoxyribonuclease RuvC |
| トポロジー制御 | 8 | 1 | gyrA: DNA gyrase subunit A / topA: DNA topoisomerase 1 / smc: Chromosome partition protein Smc |
| 転写 | 19 | 3 | sigA4: RNA polymerase sigma factor SigA4 / nusG: Transcription termination/antitermination protein NusG / rpoD: RNA polymerase sigma factor SigA1 |
| 転写制御 | 82 | 15 | rpaA: DNA-binding dual master transcriptional regulator RpaA / ntcA: Global nitrogen regulator / rsfS: Ribosomal silencing factor RsfS |
| 二成分制御系 | 36 | 8 | rpaA: DNA-binding dual master transcriptional regulator RpaA / cikB: Circadian input-output histidine kinase CikA / cikA: Circadian input-output histidine kinase CikA |
| 翻訳 | 50 | 3 | glyS: Glycine--tRNA ligase beta subunit / infC: Translation initiation factor IF-3 / gatB: Aspartyl/glutamyl-tRNA(Asn/Gln) amidotransferase subunit B |
| リボソーム | 66 | 1 | rpsF: Small ribosomal subunit protein bS6 / rpmB: Large ribosomal subunit protein bL28 / era: GTPase Era |
| RNAの加工 | 45 | 5 | rsmI: Ribosomal RNA small subunit methyltransferase I / rsmG: Ribosomal RNA small subunit methyltransferase G / dusB: tRNA-dihydrouridine synthase |
| シャペロン | 32 |  | hslO: 33 kDa chaperonin / clpB: Chaperone protein ClpB 2 / groL: Chaperonin GroEL |
| タンパク質分解 | 66 | 13 | ftsH3: ATP-dependent zinc metalloprotease FtsH / rseP: Zinc metalloprotease / clpS: Adaptor protein ClpS core domain-containing protein |
| ストレス応答 | 34 |  | hrcA: Heat-inducible transcription repressor HrcA / clpB: Chaperone protein ClpB 2 / clpB: Chaperone protein ClpB 1 |
| 酸化ストレス応答 | 14 | 3 | msrB: peptide-methionine (R)-S-oxide reductase / katG: Catalase-peroxidase / bcp: thioredoxin-dependent peroxiredoxin |
| 金属耐性 | 5 |  | chrA: Chromate transporter / srpC: Probable chromate transport protein / Synpcc7942_0895: Mercuric reductase |
| 抗生物質耐性 | 3 |  | rpsL: Small ribosomal subunit protein uS12 / uppP: Undecaprenyl-diphosphatase / Synpcc7942_0704: Chloramphenicol O-acetyltransferase |
| 毒素-抗毒素 | 12 |  | vapC: Ribonuclease VapC / vapC: Ribonuclease VapC / vapC: Ribonuclease VapC |
| 病原性・毒素 | 3 |  | vapC: Ribonuclease VapC / vapC: Ribonuclease VapC / vapC: Ribonuclease VapC |
| 防御・制限修飾 | 6 | 3 | dcm: Cytosine-specific methyltransferase / Synpcc7942_0760: Restriction endonuclease type IV Mrr domain-containing protein / Synpcc7942_1060: site-specific DNA-methyltransferase (adenine-specific) |
| 細胞分裂 | 26 | 2 | rpaA: DNA-binding dual master transcriptional regulator RpaA / mraY: Phospho-N-acetylmuramoyl-pentapeptide-transferase / scpB: Condensin subunit ScpB |
| 胞子形成・発芽 | 3 | 3 | Synpcc7942_1045: Amidase enhancer-like / Synpcc7942_1599: Sporulation stage II protein D amidase enhancer LytB N-terminal domain-containing protein / Synpcc7942_2012: Stage II sporulation protein D-like |
| 細胞壁 | 31 | 4 | mraY: Phospho-N-acetylmuramoyl-pentapeptide-transferase / glmU: Bifunctional protein GlmU / mreD: Rod shape-determining protein MreD |
| 外膜・構造 | 24 | 13 | lpxC: UDP-3-O-acyl-N-acetylglucosamine deacetylase / fabZ: 3-hydroxyacyl-[acyl-carrier-protein] dehydratase FabZ / lpxA: Acyl-[acyl-carrier-protein]--UDP-N-acetylglucosamine O-acyltransferase |
| 運動・鞭毛 | 7 | 5 | Synpcc7942_0857: CheW protein / Synpcc7942_0858: Methyl-accepting chemotaxis sensory transducer with phytochrome sensor / Synpcc7942_0859: histidine kinase |
| 線毛・付着 | 1 | 1 | Synpcc7942_1337: Integrins alpha chain |
| 輸送 | 255 | 20 | cax: Ca(2+)/H(+) antiporter / secF: Protein-export membrane protein SecF / secD: Protein translocase subunit SecD |
| 糖代謝 | 59 | 21 | gndA: 6-phosphogluconate dehydrogenase, decarboxylating / rfbC: dTDP-4-dehydrorhamnose 3,5-epimerase / pyk: Pyruvate kinase |
| ガラクトース代謝 | 1 |  | Synpcc7942_1826: UDP-glucose 4-epimerase |
| エネルギー代謝 | 4 |  | acnB: Aconitate hydratase B / fumC: Fumarate hydratase class II / Synpcc7942_0612: Citrate synthase |
| 呼吸 | 6 | 3 | ctaD: Cytochrome c oxidase subunit 1 / Synpcc7942_0202: Cbb3-type cytochrome oxidase subunit 1-like / Synpcc7942_0323: Cytochrome c biogenesis protein-like |
| 電子伝達 | 56 |  | petJ: Cytochrome c6 / apcB: Allophycocyanin, beta subunit / apcA: Allophycocyanin alpha chain |
| ATP合成 | 9 |  | atpB: ATP synthase subunit a / atpE: ATP synthase subunit c / atpF2: ATP synthase subunit b' |
| 光合成 | 144 | 3 | psbN: Protein PsbN / psbH: Photosystem II reaction center protein H / petJ: Cytochrome c6 |
| 光化学系I | 12 |  | psaK: Photosystem I reaction center subunit PsaK / psaC: Photosystem I iron-sulfur center / psaK: Photosystem I reaction center subunit PsaK |
| 光化学系II | 30 |  | psbH: Photosystem II reaction center protein H / psbO: Photosystem II extrinsic protein O / psbA: Photosystem II protein D1 1 |
| 色素(光捕集など) | 49 | 1 | apcB: Allophycocyanin, beta subunit / apcA: Allophycocyanin alpha chain / chlP: Geranylgeranyl reductase |
| 炭素濃縮 | 13 |  | ccmK3: Carboxysome shell protein CcmK3 / ccmK4: Carboxysome shell protein CcmK4 / ccmP: Carboxysome shell protein CcmP |
| 概日時計 | 8 |  | rpaA: DNA-binding dual master transcriptional regulator RpaA / ldpA: Light dependent period A / cikA: Circadian input-output histidine kinase CikA |
| 窒素代謝 | 8 |  | gltB: glutamate synthase (ferredoxin) / narB: Nitrate reductase / nrtD: Nitrate import ATP-binding protein NrtD |
| アミノ酸合成 | 78 | 5 | argG: Argininosuccinate synthase / hisB: Imidazoleglycerol-phosphate dehydratase / ilvB: Acetolactate synthase |
| 脂質代謝 | 34 | 5 | fabI: Enoyl-[acyl-carrier-protein] reductase [NADH] / acpP: Acyl carrier protein / fabF: 3-oxoacyl-[acyl-carrier-protein] synthase 2 |
| ヌクレオチド合成 | 39 | 2 | purL: Phosphoribosylformylglycinamidine synthase subunit PurL / purF: Amidophosphoribosyltransferase / tmk: Thymidylate kinase |
| 補酵素・ビタミン合成 | 84 | 22 | bioD: ATP-dependent dethiobiotin synthetase BioD / bioA: Adenosylmethionine-8-amino-7-oxononanoate aminotransferase / folB: 7,8-dihydroneopterin aldolase |
| その他の代謝 | 13 | 2 | glyA: Serine hydroxymethyltransferase / ahcY: Adenosylhomocysteinase / speE: Polyamine aminopropyltransferase |
| 酵素(その他) | 416 | 20 | sir: Sulfite reductase [ferredoxin] / rfbC: dTDP-4-dehydrorhamnose 3,5-epimerase / rfbF: Glucose-1-phosphate cytidylyltransferase |
| DNA・RNA結合(その他) | 37 | 8 | pth: Peptidyl-tRNA hydrolase / mutS2: Endonuclease MutS2 / rne: Ribonuclease, Rne/Rng family |
| 未分類 | 1212 |  | rfbG: CDP-glucose 4,6-dehydratase / petL: Cytochrome b6-f complex subunit 6 / nrtS: nitrate/nitrite transporter NrtS |

### シアノバクテリアのタグ(今あるタグで付いた)
- **概日時計 8**: rpaA・ldpA・cikA・kaiA・kaiB・kaiC ほか(PCC 6803 も 8)。
- **炭素濃縮 13**: ccmK2・ccmK3・ccmK4・ccmL・ccmM・ccmP ほか(PCC 6803 は 14)。
- 光合成 144、色素(光捕集など)49、光化学系II 30、光化学系I 12、電子伝達 56。
- 新しいタグは 0(計画のとおり)。

### 気になる点(流す前に見てほしいもの。どれも対応表の決まりのとおりに付いたもの)
- **病原性・毒素 3**: vapC 3つ(Synpcc7942_1213・Synpcc7942_1545・Synpcc7942_B2659)。キーワード Toxin による。同じ3つに「毒素-抗毒素」も付く。PCC 6803 でも同じ理由で 2(第3版のときに見たもの)。計画の5章のとおり。
- **胞子形成・発芽 3(すべて GO から)**: Synpcc7942_1045(Amidase enhancer-like)・Synpcc7942_1599・Synpcc7942_2012(Stage II sporulation protein D-like)。PCC 7942 は胞子を作らない。UniProt がこの3つに付けた GO:0030435(sporulation resulting in formation of a cellular spore)から付いた。計画にはなかった。同じ GO からは PCC 6803 に 1・枯草菌に 2 付いている。
- **線毛・付着 1(GO から)**: Synpcc7942_1337(Integrins alpha chain)。GO:0007155(cell adhesion)から。同じ GO からは大腸菌に 8・PCC 6803 に 2 付いている。
- 上の2つは、黄色ブドウ球菌の Lantibiotic(GO:0031640)と同じ「GO からの意外な当たり」。Q-24 の決まりのとおり「GO から」の札つきで出る。外すなら対応表の goExcluded に足し、部品と manifest を作り直す(数分)。ただし上のとおり、ほかの株にも同じ GO から付いた遺伝子があるので、その株の retag の SQL も要る(対応表の版が上がる)。**私のおすすめはこのまま**(札で GO からと分かり、件数も少ない)。決めるのはユーザー。

## 4. 置き換えの数
- **ほかの4株で変わる遺伝子: 0**(対応表を変えないため。retag の SQL はない)。
- **PCC 7942 で置き換わる行: 0**。本番の表にまだ PCC 7942 の行がない(部品はすべて新しい行を足す。`on conflict` で上書きになるのは、同じ部品を2回流したときだけで、値は同じ)。
- 予備のタグ(「酵素(その他)」「DNA・RNA結合(その他)」)だけの遺伝子が、ほかのタグに置き換わることもない(第3版の表で初めて付けるため、前の値がない)。

## 5. 遺伝子名(Q-30)
- 名前: NCBI 704、UniProt から 171、名前なし(地図では番号)1,901。
- 同じ名前が2つ以上の遺伝子に付くもの 40 組(cpcS 4、psbA 3、vapC 3、cysK 3、dnaK 3 など。シアノバクテリアでは psbA などが複数あるのがふつう)。URL と探す機能は遺伝子番号で区別するので、動きは変わらない。

## 6. 流したあと(私がやること)
1. `npm run test:rls`・`npm run check-tags`(replicons の2行と長さ、全遺伝子の role_tags・role_tags_go を正本と索引で照合)。
2. `available: true`、準備中の枠を外す。e2e(5株の期待値)、perf(PCC 7942 の場面)、写真(一覧が広い画面で1行5株・狭い画面で 3 + 2)。
