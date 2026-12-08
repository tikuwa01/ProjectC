# Q-24 流す前の報告(役割タグの作り直し、対応表 2026-12-08)

`npm run annotations -- sql-retag --base c06b326` と同じ正本(data/annotations の全バッチ)から作った。流す前の本番は c06b326 の時点のとおり(test:rls・check-tags で一致を確かめたもの)。

## 1. 未分類のまま残る数

地図の「未分類」(public/tags の索引。画面で数えるもの):

| 株 | 前 | 後 | 減った数 |
|---|---:|---:|---:|
| 大腸菌 | 1,412 | 1,256 | 156 |
| PCC 6803 | 2,339 | 2,106 | 233 |
| 枯草菌 | 1,892 | 1,630 | 262 |
| 計 | 5,643 | 4,992 | 651 |

うち、UniProt の詳細がある遺伝子(タグを付けられるもの)の未分類: 大腸菌 1,034 → 878、PCC 6803 1,599 → 1,366、枯草菌 1,511 → 1,249。残りは UniProt のない遺伝子(RNA など。タグを付けない)。

## 2. タグが「足す」か「置き換え」か

- 今のタグ(ふつうのタグ)を持つ遺伝子: 今のタグは残して足す。**121 遺伝子**。ふつうのタグが消える遺伝子は 0 個。
- 受け皿のタグ(「酵素(その他)」「DNA・RNA結合(その他)」)だけの遺伝子に GO からタグが付く: 受け皿は残して足す。**274 遺伝子**。
- 未分類だった遺伝子にタグが付く: **651 遺伝子**。
- **置き換えになるもの: 88 遺伝子**。今は受け皿のタグ(ほかのタグがないときだけ付く)だけの遺伝子に、キーワードから新しいタグ(胞子形成・発芽など)が付くと、受け皿のタグが外れる(いまの決まり「受け皿はほかのタグがないときだけ」のため)。株ごと: 大腸菌 0、PCC 6803 1、枯草菌 87。
  - 例: 枯草菌 sleL(Cortical fragment-lytic enzyme): 酵素(その他) → 胞子形成・発芽 / 枯草菌 sspF(Protein SspF): DNA・RNA結合(その他) → 胞子形成・発芽 / 枯草菌 spoIIE(Stage II sporulation protein E): 酵素(その他) → 胞子形成・発芽 / 枯草菌 pdaB(Probable polysaccharide deacetylase PdaB): 酵素(その他) → 胞子形成・発芽 / 枯草菌 skfB(Sporulation killing factor maturation protein SkfB): 酵素(その他) → 抗菌物質の合成
  - 受け皿も残して「足す」にしたい場合は、決まりを1つ変えれば作り直せる(SQL も作り直し)。

## 3. 新しく付く遺伝子の例(タグごと、最大5件)

「出どころ」は、そのタグを付けた理由。キーワードからのものは role_tags、GO からのものは role_tags_go(画面では「GO から」の印)。

### DNA複製(新しく 7 遺伝子: 大腸菌 1、PCC 6803 3、枯草菌 3)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | nrdD | b4238 | Anaerobic ribonucleoside-triphosphate reductase | GO から: DNA replication |
| PCC 6803 | smc | sll1120 | Chromosome partition protein Smc | GO から: DNA replication |
| 枯草菌 | smc | BSU15940 | Chromosome partition protein Smc | GO から: DNA replication |
| PCC 6803 | — | slr0925 | Single-stranded DNA-binding protein 1 | GO から: DNA replication |
| 枯草菌 | yorJ | BSU20360 | SPbeta prophage-derived uncharacterized protein YorJ | GO から: DNA replication |

### DNA修復(新しく 29 遺伝子: 大腸菌 10、PCC 6803 9、枯草菌 10)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | dksA | b0145 | RNA polymerase-binding transcription factor DksA | GO から: double-strand break repair |
| PCC 6803 | — | slr1616 | Slr1616 protein | GO から: SOS response |
| 枯草菌 | recX | BSU08520 | Regulatory protein RecX | GO から: SOS response |
| 大腸菌 | ybaV | b0442 | Uncharacterized protein YbaV | GO から: DNA repair |
| PCC 6803 | — | slr1056 | Slr1056 protein | GO から: double-strand break repair |

### 組換え(新しく 16 遺伝子: 大腸菌 5、PCC 6803 2、枯草菌 9)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | yagA | b0267 | Uncharacterized protein YagA | GO から: DNA integration |
| PCC 6803 | — | ssl2789 | Resolvase | GO から: DNA strand exchange activity |
| 枯草菌 | yefB | BSU06740 | Uncharacterized protein YefB | GO から: DNA strand exchange activity |
| 大腸菌 | yagL | b0278 | Uncharacterized protein YagL | GO から: DNA strand exchange activity |
| PCC 6803 | — | ssl5096 | Recombinase domain-containing protein | GO から: DNA strand exchange activity |

### コンピテンス(DNAの取り込み)(新しく 62 遺伝子: 大腸菌 2、PCC 6803 1、枯草菌 59)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | ycaI | b0913 | Uncharacterized protein YcaI | GO から: establishment of competence for transformation |
| PCC 6803 | recJ | sll1354 | Single-stranded-DNA-specific exonuclease RecJ | キーワード: Competence |
| 枯草菌 | clpC | BSU00860 | Negative regulator of genetic competence ClpC/MecB | キーワード: Competence |
| 大腸菌 | sxy | b0959 | Protein Sxy | キーワード: Competence |
| 枯草菌 | nin | BSU03420 | DNA-entry nuclease inhibitor | キーワード: Competence |

### トポロジー制御(新しく 3 遺伝子: PCC 6803 2、枯草菌 1)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| PCC 6803 | smc | sll1120 | Chromosome partition protein Smc | GO から: chromosome condensation |
| 枯草菌 | smc | BSU15940 | Chromosome partition protein Smc | GO から: chromosome condensation |
| PCC 6803 | — | slr6108 | Slr6108 protein | GO から: DNA topoisomerase activity |

### 転写(新しく 3 遺伝子: 大腸菌 1、PCC 6803 2)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | rof | b0189 | Protein rof | GO から: transcription antitermination |
| PCC 6803 | — | sll0185 | Sll0185 protein | GO から: DNA-templated transcription termination |
| PCC 6803 | — | ssl7053 | Ssl7053 protein | GO から: DNA-templated transcription termination |

### 転写制御(新しく 51 遺伝子: 大腸菌 10、PCC 6803 33、枯草菌 8)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | yacG | b0101 | DNA gyrase inhibitor YacG | GO から: regulation of DNA-templated transcription |
| PCC 6803 | — | sll1392 | Sll1392 protein | GO から: DNA-binding transcription factor activity, regulation of DNA-templated transcriptio |
| 枯草菌 | rsbV | BSU04710 | Anti-sigma-B factor antagonist | GO から: anti-sigma factor antagonist activity |
| 大腸菌 | dksA | b0145 | RNA polymerase-binding transcription factor DksA | GO から: regulation of DNA-templated transcription |
| PCC 6803 | — | slr0249 | Slr0249 protein | GO から: regulation of DNA-templated transcription |

### 二成分制御系(新しく 18 遺伝子: 大腸菌 1、PCC 6803 17)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | uhpC | b3667 | Membrane sensor protein UhpC | GO から: phosphorelay signal transduction system |
| PCC 6803 | — | slr1305 | histidine kinase | GO から: phosphorelay signal transduction system |
| PCC 6803 | — | slr1594 | PatA subfamily | GO から: phosphorelay signal transduction system |
| PCC 6803 | — | slr1041 | PatA subfamily | GO から: phosphorelay signal transduction system |
| PCC 6803 | — | slr1760 | Regulatory components of sensory transduction system | GO から: phosphorelay signal transduction system |

### 翻訳(新しく 8 遺伝子: 大腸菌 5、PCC 6803 2、枯草菌 1)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | secM | b0097 | Secretion monitor | GO から: regulation of translation |
| PCC 6803 | — | sll0688 | Sll0688 protein | GO から: regulation of translation |
| 枯草菌 | tex | BSU04780 | Uncharacterized protein YdcI | GO から: translation |
| 大腸菌 | ybcJ | b0528 | Putative RNA-binding protein YbcJ | GO から: translation |
| PCC 6803 | — | sll0830 | Elongation factor G-like protein | GO から: translation elongation factor activity |

### リボソーム(新しく 3 遺伝子: 大腸菌 1、PCC 6803 1、枯草菌 1)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | rimJ | b1066 | [Ribosomal protein uS5]-alanine N-acetyltransferase | GO から: ribosome biogenesis |
| PCC 6803 | obgE | slr1090 | GTPase Obg | GO から: ribosome biogenesis |
| 枯草菌 | rulQ | BSU16620 | RNA-binding protein YlxQ | GO から: ribosome biogenesis |

### RNAの加工(新しく 12 遺伝子: 大腸菌 5、PCC 6803 6、枯草菌 1)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | ykfA | b0253 | Uncharacterized protein YkfA | GO から: tRNA methylation, tRNA wobble uridine modification |
| PCC 6803 | — | slr1413 | Slr1413 protein | GO から: tRNA methylation, tRNA wobble uridine modification |
| 枯草菌 | yusF | BSU32780 | Uncharacterized protein YusF | GO から: rRNA processing |
| 大腸菌 | selU | b0503 | tRNA 2-selenouridine synthase | GO から: tRNA wobble uridine modification |
| PCC 6803 | — | sll0804 | Sll0804 protein | GO から: tRNA methylation, tRNA wobble uridine modification |

### タンパク質分解(新しく 29 遺伝子: 大腸菌 4、PCC 6803 19、枯草菌 6)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | clpS | b0881 | ATP-dependent Clp protease adapter protein ClpS | GO から: proteolysis |
| PCC 6803 | — | sll0696 | Sll0696 protein | GO から: endopeptidase activity, CAAX-box protein maturation |
| 枯草菌 | mcsA | BSU00840 | Protein-arginine kinase activator protein | GO から: proteolysis |
| 大腸菌 | yfbL | b2271 | Uncharacterized protein YfbL | GO から: proteolysis |
| PCC 6803 | — | sll1738 | Sll1738 protein | GO から: proteolysis |

### ストレス応答(新しく 14 遺伝子: 大腸菌 13、枯草菌 1)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | clpS | b0881 | ATP-dependent Clp protease adapter protein ClpS | GO から: response to heat |
| 枯草菌 | rsbX | BSU04740 | Phosphoserine phosphatase RsbX | GO から: response to heat |
| 大腸菌 | ssuD | b0935 | Alkanesulfonate monooxygenase | GO から: response to heat |
| 大腸菌 | yccX | b0968 | Acylphosphatase | GO から: response to heat |
| 大腸菌 | hflD | b1132 | High frequency lysogenization protein HflD | GO から: response to heat |

### 酸化ストレス応答(新しく 52 遺伝子: 大腸菌 44、PCC 6803 1、枯草菌 7)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | lpd | b0116 | Dihydrolipoyl dehydrogenase | GO から: response to oxidative stress |
| PCC 6803 | — | sll1289 | Sll1289 protein | GO から: antioxidant activity |
| 枯草菌 | ohrA | BSU13140 | Organic hydroperoxide resistance protein OhrA | GO から: response to oxidative stress |
| 大腸菌 | yajQ | b0426 | Nucleotide-binding protein YajQ | GO から: response to hydrogen peroxide |
| 枯草菌 | yneN | BSU18010 | Thioredoxin-like protein YneN | GO から: antioxidant activity |

### 金属耐性(新しく 3 遺伝子: 大腸菌 1、PCC 6803 2)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | msrB | b1778 | Peptide methionine sulfoxide reductase MsrB | GO から: response to cadmium ion |
| PCC 6803 | — | sll5104 | Arsenate reductase ArsI1 | GO から: response to arsenic-containing substance |
| PCC 6803 | — | slr6037 | Arsenate reductase ArsI2 | GO から: response to arsenic-containing substance |

### 防御・制限修飾(新しく 3 遺伝子: 大腸菌 1、PCC 6803 2)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | yfdM | b2356 | Putative methyltransferase YfdM | GO から: DNA restriction-modification system |
| PCC 6803 | — | sll1429 | Sll1429 protein | GO から: DNA restriction-modification system |
| PCC 6803 | — | sll0729 | Modification methylase | GO から: DNA restriction-modification system |

### 細胞分裂(新しく 12 遺伝子: 大腸菌 7、PCC 6803 3、枯草菌 2)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | yabI | b0065 | Inner membrane protein YabI | GO から: FtsZ-dependent cytokinesis |
| PCC 6803 | smc | sll1120 | Chromosome partition protein Smc | GO から: chromosome segregation |
| 枯草菌 | divIC | BSU00620 | Cell division protein DivIC | GO から: cell division |
| 大腸菌 | ycjY | b1327 | Uncharacterized protein YcjY | GO から: cell division |
| PCC 6803 | — | slr0232 | Uncharacterized membrane protein slr0232 | GO から: FtsZ-dependent cytokinesis |

### 胞子形成・発芽(新しく 303 遺伝子: PCC 6803 1、枯草菌 302)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| PCC 6803 | — | sll0252 | Sll0252 protein | GO から: sporulation resulting in formation of a cellular spore |
| 枯草菌 | sleL | BSU00160 | Cortical fragment-lytic enzyme | キーワード: Germination |
| 枯草菌 | bofA | BSU00230 | Sigma-K factor-processing regulatory protein BofA | キーワード: Sporulation |
| 枯草菌 | csfB | BSU00240 | Anti-sigma-G factor Gin | キーワード: Sporulation |
| 枯草菌 | ricT | BSU00320 | Stage 0 sporulation protein YaaT | キーワード: Sporulation |

### 細胞壁(新しく 9 遺伝子: 大腸菌 2、PCC 6803 2、枯草菌 5)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | ybhK | b0780 | Putative gluconeogenesis factor | GO から: regulation of cell shape |
| PCC 6803 | glmM | sll1758 | Phosphoglucosamine mutase | GO から: peptidoglycan biosynthetic process |
| 枯草菌 | glmM | BSU01770 | Phosphoglucosamine mutase | GO から: peptidoglycan biosynthetic process |
| 大腸菌 | glmM | b3176 | Phosphoglucosamine mutase | GO から: peptidoglycan biosynthetic process |
| PCC 6803 | — | sll0154 | Putative gluconeogenesis factor | GO から: regulation of cell shape |

### 外膜・構造(新しく 28 遺伝子: 大腸菌 4、PCC 6803 19、枯草菌 5)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | yaeI | b0164 | Phosphodiesterase YaeI | GO から: lipid A biosynthetic process |
| PCC 6803 | — | slr1066 | Slr1066 protein | GO から: lipopolysaccharide biosynthetic process |
| 枯草菌 | ykcB | BSU12880 | Putative mannosyltransferase YkcB | GO から: lipopolysaccharide biosynthetic process |
| 大腸菌 | yddL | b1472 | Protein YddL | GO から: porin activity |
| PCC 6803 | — | slr1077 | Slr1077 protein | GO から: lipopolysaccharide biosynthetic process |

### 運動・鞭毛(新しく 22 遺伝子: 大腸菌 12、PCC 6803 5、枯草菌 5)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | ybiA | b0798 | N-glycosidase YbiA | GO から: bacterial-type flagellum-dependent swarming motility |
| PCC 6803 | — | slr1043 | Slr1043 protein | GO から: chemotaxis |
| 枯草菌 | hemAT | BSU10380 | Heme-based aerotactic transducer HemAT | GO から: chemotaxis |
| 大腸菌 | ycdX | b1034 | Probable phosphatase YcdX | GO から: bacterial-type flagellum-dependent swarming motility |
| PCC 6803 | — | sll1293 | Sll1293 protein | GO から: chemotaxis |

### 線毛・付着(新しく 10 遺伝子: 大腸菌 8、PCC 6803 2)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | ybgO | b0716 | Uncharacterized protein YbgO | GO から: cell adhesion |
| PCC 6803 | — | slr1028 | Slr1028 protein | GO から: cell adhesion |
| 大腸菌 | ydeT | b1505 | Fimbrial usher domain-containing protein YdeT | GO から: cell adhesion |
| PCC 6803 | — | slr5005 | Slr5005 protein | GO から: cell adhesion |
| 大腸菌 | yehD | b2111 | Uncharacterized fimbrial-like protein YehD | GO から: cell adhesion |

### 輸送(新しく 91 遺伝子: 大腸菌 30、PCC 6803 43、枯草菌 18)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | kefF | b0046 | Glutathione-regulated potassium-efflux system ancillary prot | GO から: potassium ion transport |
| PCC 6803 | — | slr1484 | Slr1484 protein | GO から: transmembrane transport |
| 枯草菌 | ybaS | BSU01590 | Uncharacterized protein YbaS | GO から: transmembrane transporter activity |
| 大腸菌 | yabI | b0065 | Inner membrane protein YabI | GO から: transmembrane transporter activity, transmembrane transport |
| PCC 6803 | — | slr1494 | ABC transporter | GO から: ABC-type transporter activity, transmembrane transport |

### 糖代謝(新しく 87 遺伝子: 大腸菌 36、PCC 6803 23、枯草菌 28)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | yadE | b0130 | Putative polysaccharide deacetylase YadE | GO から: carbohydrate metabolic process |
| PCC 6803 | — | slr0728 | Slr0728 protein | GO から: polysaccharide biosynthetic process |
| 枯草菌 | glmM | BSU01770 | Phosphoglucosamine mutase | GO から: carbohydrate metabolic process |
| 大腸菌 | pxpA | b0713 | 5-oxoprolinase subunit A | GO から: carbohydrate metabolic process |
| PCC 6803 | glmS | sll0220 | Glutamine--fructose-6-phosphate aminotransferase [isomerizin | GO から: carbohydrate metabolic process |

### ガラクトース代謝(新しく 2 遺伝子: 枯草菌 2)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 枯草菌 | rhgZ | BSU07080 | Beta-galactosidase YesZ | GO から: galactose metabolic process |
| 枯草菌 | ganA | BSU34130 | Beta-galactosidase GanA | GO から: galactose metabolic process |

### エネルギー代謝(新しく 12 遺伝子: 大腸菌 8、PCC 6803 1、枯草菌 3)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | lpd | b0116 | Dihydrolipoyl dehydrogenase | GO から: tricarboxylic acid cycle |
| PCC 6803 | — | slr0370 | Probable succinate-semialdehyde dehydrogenase [NADP(+)] | GO から: tricarboxylic acid cycle |
| 枯草菌 | pdhC | BSU14600 | Dihydrolipoyllysine-residue acetyltransferase component of p | GO から: tricarboxylic acid cycle |
| 大腸菌 | yahF | b0320 | Uncharacterized protein YahF | GO から: tricarboxylic acid cycle |
| 枯草菌 | ansB | BSU23570 | Aspartate ammonia-lyase | GO から: tricarboxylic acid cycle |

### 呼吸(新しく 54 遺伝子: 大腸菌 49、PCC 6803 1、枯草菌 4)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | erpA | b0156 | Iron-sulfur cluster insertion protein ErpA | GO から: anaerobic respiration |
| PCC 6803 | — | sll0160 | Sll0160 protein | GO から: respiratory electron transport chain |
| 枯草菌 | yjgC | BSU12160 | Formate dehydrogenase catalytic subunit ForC | GO から: respiratory electron transport chain |
| 大腸菌 | dmsA | b0894 | Dimethyl sulfoxide reductase DmsA | GO から: anaerobic respiration |
| 枯草菌 | resC | BSU23130 | Cytochrome c biogenesis protein ResC | GO から: cytochrome complex assembly |

### 光合成(新しく 3 遺伝子: PCC 6803 3)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| PCC 6803 | — | slr0149 | Cyanobacterial bilin biosynthesis-associated globin slr0149 | GO から: photosynthesis |
| PCC 6803 | — | ssr3304 | Ssr3304 protein | GO から: photosynthesis |
| PCC 6803 | — | ssr0330 | Ferredoxin-thioredoxin reductase, variable chain | GO から: photosynthesis |

### 光捕集・色素(新しく 4 遺伝子: PCC 6803 3、枯草菌 1)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| PCC 6803 | — | slr1780 | Ycf54-like protein | GO から: chlorophyll biosynthetic process |
| 枯草菌 | farP | BSU10810 | Farnesyl diphosphate phosphatase YisP | GO から: carotenoid biosynthetic process |
| PCC 6803 | — | slr0149 | Cyanobacterial bilin biosynthesis-associated globin slr0149 | GO から: phycobilisome |
| PCC 6803 | — | ssr3304 | Ssr3304 protein | GO から: chlorophyll biosynthetic process |

### 概日時計(新しく 1 遺伝子: PCC 6803 1)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| PCC 6803 | — | sll1596 | Circadian clock protein KaiB2 | GO から: rhythmic process |

### アミノ酸合成(新しく 17 遺伝子: 大腸菌 7、PCC 6803 4、枯草菌 6)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | mhpE | b0352 | 4-hydroxy-2-oxovalerate aldolase | GO から: L-leucine biosynthetic process |
| PCC 6803 | — | slr0682 | Histidinol dehydrogenase homolog | GO から: L-histidine biosynthetic process |
| 枯草菌 | dat | BSU09670 | D-alanine aminotransferase | GO から: amino acid biosynthetic process |
| 大腸菌 | ybiB | b0800 | DNA-binding protein YbiB | GO から: L-tryptophan biosynthetic process |
| PCC 6803 | — | sll1119 | Uncharacterized protein sll1119 | GO から: L-threonine biosynthetic process |

### 脂質代謝(新しく 30 遺伝子: 大腸菌 7、PCC 6803 9、枯草菌 14)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | ynbA | b1408 | Inner membrane protein YnbA | GO から: phospholipid biosynthetic process |
| PCC 6803 | — | slr1119 | Slr1119 protein | GO から: lipid catabolic process |
| 枯草菌 | ycsD | BSU04030 | Uncharacterized protein YcsD | GO から: fatty acid biosynthetic process |
| 大腸菌 | ynjF | b1758 | Inner membrane protein YnjF | GO から: phospholipid biosynthetic process |
| PCC 6803 | — | slr1619 | Slr1619 protein | GO から: lipid biosynthetic process |

### ヌクレオチド合成(新しく 6 遺伝子: 大腸菌 3、PCC 6803 1、枯草菌 2)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | rihC | b0030 | Non-specific ribonucleoside hydrolase RihC | GO から: purine nucleobase metabolic process |
| PCC 6803 | — | sll0509 | Ap-4-A phosphorylase II | GO から: nucleotide metabolic process |
| 枯草菌 | hinT | BSU10030 | Protein hit | GO から: nucleotide metabolic process |
| 大腸菌 | yhfW | b3380 | Uncharacterized protein YhfW | GO から: nucleotide metabolic process |
| 枯草菌 | deoB | BSU23500 | Phosphopentomutase | GO から: nucleotide metabolic process |

### 補酵素・ビタミン合成(新しく 34 遺伝子: 大腸菌 10、PCC 6803 15、枯草菌 9)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | ribF | b0025 | Bifunctional riboflavin kinase/FMN adenylyltransferase | GO から: riboflavin biosynthetic process |
| PCC 6803 | — | slr1300 | Uncharacterized protein slr1300 | GO から: ubiquinone biosynthetic process |
| 枯草菌 | pdxS | BSU00110 | Pyridoxal 5'-phosphate synthase subunit PdxS | GO から: pyridoxine biosynthetic process |
| 大腸菌 | cof | b0446 | HMP-PP phosphatase | GO から: thiamine biosynthetic process |
| PCC 6803 | — | sll0936 | Uncharacterized protein sll0936 | GO から: ubiquinone biosynthetic process |

### 抗菌物質の合成(新しく 53 遺伝子: 大腸菌 2、PCC 6803 1、枯草菌 50)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | ydgJ | b1624 | Uncharacterized oxidoreductase YdgJ | GO から: antibiotic biosynthetic process |
| PCC 6803 | — | slr0378 | 7-beta-(4-carbaxybutanamido)cephalosporanic acid acylase | GO から: antibiotic biosynthetic process |
| 枯草菌 | skfB | BSU01920 | Sporulation killing factor maturation protein SkfB | キーワード: Antibiotic biosynthesis, Bacteriocin biosynthesis |
| 大腸菌 | yhhX | b3440 | Uncharacterized oxidoreductase YhhX | GO から: antibiotic biosynthetic process |
| 枯草菌 | skfC | BSU01935 | Sporulation-killing factor biosynthesis protein SkfC | キーワード: Antibiotic biosynthesis, Bacteriocin biosynthesis |

### その他の代謝(新しく 6 遺伝子: 大腸菌 4、PCC 6803 1、枯草菌 1)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | lpd | b0116 | Dihydrolipoyl dehydrogenase | GO から: one-carbon metabolic process |
| PCC 6803 | speB | sll1077 | Guanidine hydrolase | GO から: putrescine biosynthetic process |
| 枯草菌 | hutG | BSU39380 | Formimidoylglutamase | GO から: putrescine biosynthetic process |
| 大腸菌 | gcvP | b2903 | Glycine dehydrogenase (decarboxylating) | GO から: one-carbon metabolic process |
| 大腸菌 | gcvH | b2904 | Glycine cleavage system H protein | GO から: one-carbon metabolic process |

### 酵素(その他)(新しく 64 遺伝子: 大腸菌 10、PCC 6803 33、枯草菌 21)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | yafE | b0210 | Uncharacterized protein YafE | GO から: methyltransferase activity |
| PCC 6803 | — | sll1407 | Sll1407 protein | GO から: methyltransferase activity |
| 枯草菌 | trmNF | BSU00340 | Probable RNA methyltransferase YabB | GO から: methyltransferase activity |
| 大腸菌 | ydeM | b1497 | Anaerobic sulfatase-maturating enzyme homolog YdeM | GO から: oxidoreductase activity |
| PCC 6803 | — | slr1117 | Slr1117 protein | GO から: methyltransferase activity |

### DNA・RNA結合(その他)(新しく 44 遺伝子: 大腸菌 11、PCC 6803 23、枯草菌 10)

| 株 | 遺伝子 | 番号 | タンパク質名 | 出どころ |
|---|---|---|---|---|
| 大腸菌 | rnk | b0610 | Regulator of nucleoside diphosphate kinase | GO から: DNA binding |
| PCC 6803 | — | slr1110 | Slr1110 protein | GO から: RNA binding |
| 枯草菌 | yccF | BSU02720 | Uncharacterized protein YccF | GO から: DNA binding |
| 大腸菌 | ybfD | b0706 | H repeat-associated putative transposase YbfD | GO から: DNA binding |
| PCC 6803 | — | sll1716 | Transposase | GO から: DNA binding |


## 4. 気になる点(決めるのはユーザー)

新しい3タグが、GO から枯草菌のほかの株にも付く(合わせて 7 遺伝子。どれも「GO から」の印が付く):

| 株 | 番号 | タンパク質名 | 付くタグ | GO |
|---|---|---|---|---|
| PCC 6803 | sll0252 | Sll0252 protein(未レビュー) | 胞子形成・発芽 | GO:0030435 sporulation resulting in formation of a cellular spore |
| 大腸菌 | b0913 | Uncharacterized protein YcaI | コンピテンス(DNAの取り込み) | GO:0030420 establishment of competence for transformation |
| 大腸菌 | b1624 | Uncharacterized oxidoreductase YdgJ | 抗菌物質の合成 | GO:0017000 antibiotic biosynthetic process |
| 大腸菌 | b3440 | Uncharacterized oxidoreductase YhhX | 抗菌物質の合成 | GO:0017000 antibiotic biosynthetic process |
| PCC 6803 | slr0378 | 7-beta-(4-carbaxybutanamido)cephalosporanic acid acylase(未レビュー) | 抗菌物質の合成 | GO:0017000 antibiotic biosynthetic process |

(大腸菌の sxy・PCC 6803 の recJ などはキーワードから。上の表は GO だけから付くもの)

- PCC 6803(シアノバクテリア)は胞子を作らないので、sll0252 の「胞子形成・発芽」は違和感がある。UniProt の GO のとおりではある。
- このまま(GO のとおり、印付き)でよいか、GO:0030435 や GO:0017000 を goExcluded(GO から付けない組)に入れるかは、ユーザーが決める。入れる場合は対応表を直して作り直す(SQL も作り直し)。
- タグの一覧は、PCC 6803 で 44 → 48 個に増える(新しい3タグ各1遺伝子と、GO からの「線毛・付着」2遺伝子)。
