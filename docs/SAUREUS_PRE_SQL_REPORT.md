# 黄色ブドウ球菌 NCTC 8325: 流す前の報告(2026-12-08)

> **追記(2026-12-08、6章の決定のあと)**: ユーザーが (b) を選んだ。GO:0031640 を「病原性・毒素」から外し(goExcluded)、部品 018〜027 と manifest を作り直した。SAOUHSC_01953 は未分類に戻り、**病原性・毒素 89(すべてキーワードから)、未分類 1,187**、部品 027 のあとの件数は **15,748 / 110,721**(1行減る)。ほかの3株のタグと retag-2026-12-08-v3 の SQL は変わらない。下の本文は決定の前の値のまま。

計画は docs/SAUREUS_PLAN.md(2026-12-08 ユーザー承認)。SQL はまだ流していない。数はすべて、コミット済みのファイルから数えた値。

## 1. 流す順番

| 順 | ファイル | 中身 | 流したあとの件数(遺伝子 / 項目) |
|---|---|---|---|
| 1 | `supabase/migrations/20261208100000_add_saureus_nctc8325_replicon.sql` | replicons に1行(`saureus-nctc8325:chr`、2,821,361 bp)。最後の select で1行が返る | (詳細の表は変わらない) |
| 2 | `data/annotations/sql/retag-2026-12-08-v3/001.sql`(1本、18 KB) | 対応表 第3版で、ほかの3株の変わる 66 遺伝子の `role_tags`・`role_tags_go` を入れ直す。最初に、全遺伝子の `role_tags`・`role_tags_go` の出典の版を `role-tag-map 2026-12-08-v3` に直す update が2つ | 12,876 / 91,186(件数は変わらない) |
| 3 | `data/annotations/sql/basic-saureus-nctc8325/001.sql` 〜 `027.sql`(27本、計 5.16 MB、1本 200 KB 以下) | 黄色ブドウ球菌 2,872 遺伝子の詳細(名前・UniProt・役割タグ) | 027 のあと 15,748 / 110,722(各ファイルの期待値は manifest.json) |

- どのファイルも、何度流しても同じ結果。手元の Postgres 16 で、migration → 5.5b → 枯草菌 001〜040 → retag 第2版 → **retag 第3版を2回 → 黄色ブドウ球菌 001〜027 を2回** と流し、件数が manifest と一致(12,876 / 91,186 → 15,748 / 110,722)。表の全 110,722 行が annotations.json と1つ残らず一致した。
- retag の SQL は、第2版のときは `role_tags_go` の全 756 行を入れ直す形だった(出典の版が変わるため)。今回は版を update で直すようにして、値の変わる 66 遺伝子だけにした(1本・18 KB)。
- 001.sql の SHA-256 などは各 manifest.json にある。

## 2. 未分類の数

| 株 | 未分類(流したあと) | 前 | 全遺伝子 |
|---|---|---|---|
| 黄色ブドウ球菌 NCTC 8325 | **1,186(41%)**: UniProt あり 1,085、UniProt の対応なし(tRNA・rRNA などの RNA 遺伝子と偽遺伝子)101 | 第2版の表なら 1,227(計画の見積もり ≒1,187 とほぼ同じ) | 2,872 |
| 大腸菌 MG1655 | 1,253 | 1,256 | |
| 枯草菌 168 | 1,625 | 1,630 | |
| PCC 6803 | 2,106 | 2,106 | |

## 3. 黄色ブドウ球菌のタグごとの数と例

44 タグ。「うち GO から」は `role_tags_go`(GO の穴埋め、パネルでは「GO から」の札)で付いた数。例は NCBI の遺伝子名のある遺伝子を優先し、タンパク質名は UniProt のもの。

| タグ | 遺伝子数 | うち GO から | 例(遺伝子名: UniProt のタンパク質名) |
|---|---|---|---|
| DNA複製 | 31 | 5 | dnaA: Chromosomal replication initiator protein DnaA / recF: DNA replication and repair protein RecF / priA: Replication restart protein PriA |
| DNA修復 | 43 | 8 | recF: DNA replication and repair protein RecF / recR: Recombination protein RecR / mfd: Transcription-repair-coupling factor |
| 組換え | 26 | 6 | recR: Recombination protein RecR / recG: ATP-dependent DNA helicase RecG / xerC: Tyrosine recombinase XerC |
| コンピテンス(DNAの取り込み) | 5 | 3 | SAOUHSC_00961: Competence protein ComK / SAOUHSC_01639: Type II secretion system protein / SAOUHSC_01640: Competence protein ComGC C-terminal domain-containing protein |
| トポロジー制御 | 8 | 1 | gyrB: DNA gyrase subunit B / gyrA: DNA gyrase subunit A / smc: Chromosome partition protein Smc |
| 転写 | 15 |  | nusG: Transcription termination/antitermination protein NusG / rpoB: DNA-directed RNA polymerase subunit beta / rpoC: DNA-directed RNA polymerase subunit beta' |
| 転写制御 | 143 | 16 | walR: Transcriptional regulatory protein WalR / norG: HTH-type transcriptional regulator NorG / sarS: HTH-type transcriptional regulator SarS |
| 二成分制御系 | 29 | 1 | walR: Transcriptional regulatory protein WalR / walK: Sensor protein kinase WalK / hptR: Transcriptional regulatory protein HptR |
| 翻訳 | 44 | 1 | serS: Serine--tRNA ligase / metG: Methionine--tRNA ligase / rqcP: RQC P-site tRNA stabilizing factor |
| リボソーム | 68 | 1 | rplI: Large ribosomal subunit protein bL9 / rpsF: Small ribosomal subunit protein bS6 / rpsR: Small ribosomal subunit protein bS18 |
| RNAの加工 | 43 |  | rlmH: Ribosomal RNA large subunit methyltransferase H / rsmI: Ribosomal RNA small subunit methyltransferase I / rnmV: Ribonuclease M5 |
| シャペロン | 25 |  | hslO: 33 kDa chaperonin / clpC: ATP-dependent Clp protease ATP-binding subunit ClpC / clpB: Chaperone protein ClpB |
| タンパク質分解 | 56 | 7 | lytM: Glycyl-glycine endopeptidase LytM / ssl1: Staphylococcal superantigen-like 1 / ftsH: ATP-dependent zinc metalloprotease FtsH |
| ストレス応答 | 21 |  | sodM: Superoxide dismutase [Mn/Fe] 2 / ldh1: L-lactate dehydrogenase 1 / scdA: Iron-sulfur cluster repair protein ScdA |
| 酸化ストレス応答 | 12 | 5 | ahpC: Alkyl hydroperoxide reductase C / katA: Catalase / msrB: Peptide methionine sulfoxide reductase MsrB |
| 金属耐性 | 2 |  | arsC: Arsenate reductase / SAOUHSC_01893: Arsenical pump membrane protein |
| 抗生物質耐性 | 17 |  | gyrA: DNA gyrase subunit A / mepA: Multidrug export protein MepA / graR: Response regulator protein GraR |
| 毒素-抗毒素 | 6 |  | mazF: Endoribonuclease MazF / mazE: Antitoxin MazE / SAOUHSC_00377: Endoribonuclease MazF |
| 病原性・毒素 | 90 | 1 | plc: 1-phosphatidylinositol phosphodiesterase / spa: Immunoglobulin G-binding protein A / sarS: HTH-type transcriptional regulator SarS |
| 防御・制限修飾 | 5 |  | SAOUHSC_00162: Type I restriction enzyme endonuclease subunit / SAOUHSC_00397: site-specific DNA-methyltransferase (adenine-specific) / SAOUHSC_00398: Restriction modification system specificity subunit, putative |
| 細胞分裂 | 32 | 3 | sbnI: ATP-dependent L-serine kinase SbnI / sle1: N-acetylmuramoyl-L-alanine amidase sle1 / spoVG: Putative septation protein SpoVG |
| 胞子形成・発芽 | 1 |  | SAOUHSC_01187: Serine/threonine-protein kinase PrkC |
| 細胞壁 | 78 | 7 | spa: Immunoglobulin G-binding protein A / tarI': Ribitol-5-phosphate cytidylyltransferase 2 / tarJ': Ribulose-5-phosphate reductase 2 |
| 外膜・構造 | 4 | 2 | fabZ: 3-hydroxyacyl-[acyl-carrier-protein] dehydratase FabZ / SAOUHSC_00118: UDP-glucose 4-epimerase / SAOUHSC_00762: Undecaprenyl/decaprenyl-phosphate alpha-N-acetylglucosaminyl 1-phosphate transferase |
| 線毛・付着 | 2 |  | fnbA: Fibronectin-binding protein A / sraP: Serine-rich adhesin for platelets |
| 輸送 | 323 | 32 | sbnD: Staphyloferrin B transporter / phnC: Phosphonates import ATP-binding protein PhnC / ptsG: PTS system glucose-specific EIICBA component |
| 糖代謝 | 62 | 17 | murQ: N-acetylmuramic acid 6-phosphate etherase / pflB: Formate acetyltransferase / pflA: Pyruvate formate-lyase-activating enzyme |
| アラビノース代謝 | 1 |  | araB: Ribulokinase |
| ラクトース分解 | 8 |  | lacD: Tagatose 1,6-diphosphate aldolase / lacC: Tagatose-6-phosphate kinase / lacB: Galactose-6-phosphate isomerase subunit LacB |
| エネルギー代謝 | 12 | 2 | sdhB: succinate dehydrogenase / sucC: Succinate--CoA ligase [ADP-forming] subunit beta / sucD: Succinate--CoA ligase [ADP-forming] subunit alpha |
| 呼吸 | 5 | 3 | qoxB: Probable quinol oxidase subunit 1 / qoxA: Probable quinol oxidase subunit 2 / SAOUHSC_01067: DUF420 domain-containing protein |
| 電子伝達 | 10 |  | qoxB: Probable quinol oxidase subunit 1 / qoxA: Probable quinol oxidase subunit 2 / trxA: Thioredoxin |
| ATP合成 | 8 |  | atpC: ATP synthase epsilon chain / atpD: ATP synthase subunit beta / atpG: ATP synthase gamma chain |
| 色素(光捕集など) | 6 |  | aldH1: 4,4'-diaponeurosporen-aldehyde dehydrogenase / crtN: 4,4'-diapophytoene desaturase (4,4'-diaponeurosporene-forming) / crtM: 4,4'-diapophytoene synthase |
| 窒素代謝 | 8 |  | gltD: NADH-glutamate synthase small subunit, putative / narT: Probable nitrate transporter NarT / SAOUHSC_00435: Glutamate synthase, large subunit, putative |
| アミノ酸合成 | 77 | 8 | sbnA: N-(2-amino-2-carboxyethyl)-L-glutamate synthase / sbnH: 2-[(L-alanin-3-ylcarbamoyl)methyl]-2-hydroxybutanedioate decarboxylase / argB: Acetylglutamate kinase |
| 脂質代謝 | 43 | 8 | plc: 1-phosphatidylinositol phosphodiesterase / lip2: Lipase 2 / fabH: Beta-ketoacyl-[acyl-carrier-protein] synthase III |
| ヌクレオチド合成 | 39 | 1 | purA: Adenylosuccinate synthetase / deoB: Phosphopentomutase / xpt: Xanthine phosphoribosyltransferase |
| 補酵素・ビタミン合成 | 68 | 7 | pdxS: Pyridoxal 5'-phosphate synthase subunit PdxS / chdC: Coproheme decarboxylase / menA: 1,4-dihydroxy-2-naphthoate octaprenyltransferase |
| 抗菌物質の合成 | 2 | 1 | SAOUHSC_00144: Putative long chain fatty acid-CoA ligase VraA / SAOUHSC_02876: Aminotransferase |
| その他の代謝 | 9 | 2 | sbnH: 2-[(L-alanin-3-ylcarbamoyl)methyl]-2-hydroxybutanedioate decarboxylase / folD: Bifunctional protein FolD / fhs: Formate--tetrahydrofolate ligase |
| 酵素(その他) | 430 | 14 | nnrD: ADP-dependent (S)-NAD(P)H-hydrate dehydratase / hutH: Histidine ammonia-lyase / sbnA: N-(2-amino-2-carboxyethyl)-L-glutamate synthase |
| DNA・RNA結合(その他) | 50 | 15 | sbnI: ATP-dependent L-serine kinase SbnI / pth: Peptidyl-tRNA hydrolase / rnr: Ribonuclease R |
| 未分類 | 1186 |  | essB: Type VII secretion system protein EssB / ychF: Ribosome-binding ATPase YchF / selX: Enterotoxin-like toxin X |

### 新しいタグ・名前を直したタグ
- **病原性・毒素 90**: キーワードから 89(Virulence・Toxin・Cytolysis・Hemolysis)、GO から 1。例: spa(Immunoglobulin G-binding protein A)、clfA・clfB・fnbA、溶血素・ロイコシジン(hly・hld・hlgB・hlgC・lukDv・lukEv)、scn、ssl1・ssl3・ssl4・ssl7・ssl10・sl11(superantigen-like)、esxA・esxB・essC(VII 型分泌)、sarA・mgrA・saeR/saeS(病原性の調節)、isdB。
  - UniProt の項目に Virulence のキーワードがあれば、酵素や調節因子も入る(例: eno Enolase、clpC、mprF、rny)。
  - **気になる1件(GO から)**: SAOUHSC_01953「Lantibiotic」。GO:0031640 killing of cells of another organism(UniProt が Cytolysis・Hemolysis と同じ意味とした GO)から付いた。ランチビオティックはほかの細菌を殺すペプチドで、宿主への病原性とは違う。→ 4章の質問
- **色素(光捕集など)6**: crtM・crtN・crtO・crtP・crtQ・aldH1(staphyloxanthin を作る酵素。計画のとおり)
- **細胞壁 78**: Teichoic acid biosynthesis(KW-0777)で新しく付いたのは1件(SAOUHSC_02649、Teichoic acid poly(glycerol phosphate) polymerase-like。前は「酵素(その他)」)。ほかの tag・tar の遺伝子は、前から別のキーワードで「細胞壁」だった。

### 第2版の表と比べて変わる黄色ブドウ球菌の遺伝子(98)
| 変わり方 | 数 | 例 |
|---|---|---|
| 未分類 → 病原性・毒素 | 41 | SAOUHSC_00191(Staphylococcal complement inhibitor)、lrgA、lrgB、esxA、esaA、esxB |
| 病原性・毒素を足すだけ | 39 | plc、spa、sarS、lytM、ssl1、sle1、clpC、sarA |
| 病原性・毒素を足し、色素の名前が変わる | 4 | aldH1、crtN、crtM、crtP |
| 色素の名前だけ変わる | 2 | crtQ、crtO |
| **置き換え**(予備のタグがなくなる) | **7** | 酵素(その他)→ 病原性・毒素: cvfC・ssaA2・fphB。DNA・RNA結合(その他)→ 病原性・毒素: essC。両方の予備 → 病原性・毒素: rny。酵素(その他)→ 細胞壁: SAOUHSC_02649。oatA は予備のタグと、GO から付いていた「外膜・構造」がなくなり、病原性・毒素になる(GO の穴埋めは、キーワードで未分類か予備のタグだけの遺伝子にだけ付くため) |
| GO から病原性・毒素 | 1 | SAOUHSC_01953(Lantibiotic) |

## 4. ほかの3株で変わる遺伝子(66。retag-2026-12-08-v3)

| 株 | 病原性・毒素が付く | うち未分類から | うち置き換え | 色素の名前 |
|---|---|---|---|---|
| 枯草菌 168 | 10 | 5(pftA・pftB・spbC・rttO・cidA) | 4(酵素(その他)→: rttL・yokI・rttG・rtbD。どれも Toxin) | 1(GO から。BSU10810) |
| 大腸菌 MG1655 | 9 | 3(essD・hlyE・essQ) | 1(hipH Toxin YjjJ。予備のタグ2つ → 病原性・毒素) | 0 |
| PCC 6803 | 2(sll5094・sll7003。VapC、毒素-抗毒素と両方) | 0 | 0 | 44(キーワード 41、GO から 3) |
| 計 | 21 | 8 | 5 | 45 |

- 足すだけの例: 大腸菌 cspD(Cold shock-like protein CspD)・rnr(Ribonuclease R)・slyA・rzoD・rzoR、枯草菌 wapA。UniProt が Toxin・Virulence を付けているもの。「病原性・毒素」の名前からは意外に見えるかもしれない。
- 細胞壁(KW-0777)で変わる遺伝子は、ほかの3株にはなかった。GO から新しく病原性・毒素が付く遺伝子もなかった。
- 対応表の GO: 病原性・毒素に GO:0090729 toxin activity(KW-0800 から)と GO:0031640 killing of cells of another organism(KW-0204・KW-0354 から)。細胞壁に GO:0019350 teichoic acid biosynthetic process(KW-0777 から)。どれも UniProt のキーワードの項目にある GO(第2版と同じ作り方)。

## 5. 遺伝子名(Q-30)
- 名前: NCBI 219、UniProt から 604、名前なし(地図では番号)2,049。計画の「UniProt にあと 611」は見積もりで、実際に照合済みの UniProt の主な名前で数えると 604。
- 同じ名前が2つの遺伝子に付くものが 12 組(deoD・deoC・argF・murA など。NCBI の名前どうしでも rpmG・rpsN・secY・cbiO がある)。URL と探す機能は遺伝子番号で区別するので、動きは変わらない。

## 6. 流す前に決めてほしいこと
- **SAOUHSC_01953(Lantibiotic)の「病原性・毒素」(GO から)をどうするか**。
  - (a) このまま。Q-24 で決めたとおり、意外な GO の当たりは「GO から」の札つきで残す。
  - (b) GO:0031640 を「病原性・毒素」から外す(goExcluded に足す。理由: ほかの細菌を殺すのは宿主への病原性ではない)。このとき、病原性・毒素は 89 件(すべてキーワードから)になり、この遺伝子は未分類に戻る。黄色ブドウ球菌の部品(この遺伝子を含むファイルと、それより後のファイルの期待件数)と manifest を作り直す(数分。ほかの3株の retag の SQL は変わらない)。
  - おすすめは (b)。GO:0031640 で当たるのはこの1件だけで、名前の意味とずれるため。
