# 公開前のチェックリスト(v1「閲覧のみ」)

公開できる状態にするために、要ることを実際に調べて一つの表にした。調べた日はすべて **2026-12-10**、対象は main @ 3de51b1(本番の workers.dev と同じ)。

- 状態: **済み** / **要作業** / **判断が要る**(SPEC.md 10章の Q 番号)
- 時期: **必須**(公開に必須) / **あると良い** / **公開後**(公開後でよい)
- この文書を作った作業では、アプリのコード・配信の設定(wrangler.jsonc)・ワークフローは変えていない。足したのは、テスト(e2e/supabase-down.spec.ts)と文書だけ。アプリが変わっていないことは、画素の比較(scripts/compare-screens.ts、main 3de51b1 と今のビルド)の 57 場面すべてが同じことで確かめた。変える案には「どの場面がどう変わるか」を書き、決まってから別の作業で入れる。
- 本番の URL は `https://projectc.<サブドメイン>.workers.dev`(docs/PREVIEW.md)。
- **2026-12-10 更新(公開に必須の作業)**: ユーザーが Q-21・Q-40〜Q-45 を決め(Q-46 は公開後、タスク6の前)、必須の A1・A2 と、A3・A5、決まった Q をまとめて入れた。下の表の状態はこの作業のあとのもの。A4・A6 は公開後の候補として残した。

## 0. まとめ

| 区分 | 必須 | あると良い | 公開後 |
|---|---|---|---|
| 済み | 20(A1・A2 と Q-21・Q-40・Q-42〜Q-45 を足した) | 3(A3・A5・Q-41) | 0 |
| 要作業 | 0 | 0 | 2(A6・A7。A4 は 2026-12-14 に直した) |
| 判断が要る | 0 | 0 | 1(Q-46。タスク6の前) |

要作業の一覧(A1・A2・A3・A5 は 2026-12-10 に入れた。A4・A6・A7 は公開後):

| 番号 | 中身 | 時期 | 変わる場面 |
|---|---|---|---|
| A1 | 「出典とライセンス」に BacDive(CC BY 4.0)の節を足す | 必須 → **済み** | 「出典とライセンス」の窓に節が1つ増えた。地図は変わらない |
| A2 | Q-43 で決めた窓口(説明とリンク)を置く | 必須 → **済み** | 「出典とライセンス」の窓の最初の節「このサイトについて・連絡先」(下の 4節) |
| A3 | Firefox で「探す」を Esc で閉じると、探す文字が消える(札が出ない) | あると良い → **済み** | 入力欄の Esc で Firefox の既定の動き(中身を消す)を止めた。前回 Firefox で落ちた 11 件のうち 11 件が通るようになった(6.1) |
| A4 | 初期データにない遺伝子の URL は、保存先が答えないとき、パネルが開くまで 7.5〜8.6 秒待つ | **済み(2026-12-14)** | 周辺の遺伝子のファイルで見つかればすぐ開き、見つからないとき(訪問者の追加の URL)だけ訪問者の追加を待つようにした(src/map/MapView.tsx の resolveMissingGene)。e2e/supabase-down.spec.ts で、答えが来ない・503 などの5場面とも b0002 のパネルが 0.15〜0.19 秒で開く(前は 7.6〜8.6 秒)。入れなかった理由: 待ち時間を短くするだけでは、遅い回線(遅い 3G は往復 2 秒、事前確認と本体で 4 往復以上)で誤って「読めませんでした」になる。503 の待ちは supabase-js のやり直しから来る。代わりの小さい案(約 10 行): URL の遺伝子は、周辺の遺伝子のファイルで見つかればすぐ開き、見つからないときだけ訪問者の追加を待つ |
| A5 | 細かい読み上げの直し(下部の版の文字のコントラスト、UniProt のリンクの名前、「探す」の候補の灰色の文字) | あると良い → **済み** | 右下の行と「探す」の候補の灰色を `#4b5563` に。5株の実際の背景で測った(6.2)。UniProt のリンクの名前は見える文字で始まる(見た目は変わらない) |
| A6 | 遅い 3G(スマートフォン相当)で最初の表示が 7.4〜7.7 秒(仕様の「一般的な回線で3秒以内」は 4G で満たす) | **公開後** | 直すなら、最初に読む JS を小さくする(見た目は変わらない) |
| A7 | WebKit(Safari)・Firefox の e2e の落ち方を、実機の確かめ(6節の手順表)で仕分ける | 公開後 | なし(確かめだけ。実機の最終確認はユーザーが行う。2026-12-14、SPEC.md Q-50) |

## 1. 公開の形

| 項目 | 状態 | 時期 | 根拠(2026-12-10) | Q |
|---|---|---|---|---|
| 公開先と本番のブランチ | 済み | 必須 | Cloudflare Workers の静的アセット。main への push で本番が更新される(docs/PREVIEW.md)。check-run「Workers Builds: projectc」が 3de51b1 で成功 | — |
| 配信の設定 | 済み | 必須 | wrangler.jsonc は `assets.directory ./dist`・`workers_dev`・`preview_urls` だけ。Worker のスクリプトはない(静的アセットの要求は無料・無制限。公式 [1]) | — |
| サイトの名前・説明文 | **済み** | 必須 | `<title>` は「細菌ゲノム・プラスミド探索ビューア」。`<meta name="description">` と OGP の説明は「細菌の環状DNAとプラスミドに地図のようにズームインして、遺伝子とタンパク質を探せるビューアです。大腸菌 K-12 MG1655 など5株を収録。」 | Q-40 |
| 独自ドメイン | **済み(workers.dev のまま)** | あると良い | 今は workers.dev だけ。**独自ドメインにしたら、index.html の `og:url`・`og:image`(絶対 URL で本番の workers.dev を書いている)と README の URL を直す** | Q-41 |
| セキュリティのヘッダ | **済み** | 必須 | public/_headers: CSP(`default-src 'self'`、connect-src は自分と Supabase だけ、`frame-ancestors 'none'` など)・`X-Content-Type-Options: nosniff`・`Referrer-Policy: strict-origin-when-cross-origin`・`Permissions-Policy`。`/assets/*` だけ長いキャッシュ。単体テスト tests/headers.test.ts(connect-src が .env.production の URL と同じ、規則の数と行の長さの上限)。本番と同じ値のビルドに同じヘッダを付けて、Chromium・Firefox・WebKit で一覧・遺伝子のパネル(詳細の読み込み)・タグ・探す・お気に入りの書き出し・出典とライセンスの窓・404 を開き、**CSP の違反 0、コンソールのエラー 0**(3つとも)。CSP が効いていることは、わざと style 属性とスクリプトを足して、3つとも違反として止まることで確かめた。Turnstile(タスク6-1、2026-12-15)のため、script-src・frame-src に `https://challenges.cloudflare.com` を足した(Cloudflare の公式の指定どおり。connect-src は不要)。`/api/*` の答えは Worker が返すので、このヘッダは付かない | Q-42 |
| プレビューの URL が検索に出ないこと | **済み(Cloudflare が付ける)** | あると良い | 2026-12-10 にブランチのプレビュー(`claude-pensive-ritchie-1a59go-projectc.<サブドメイン>.workers.dev`)の応答を見ると `x-robots-tag: noindex` が付いていた。公式: 「To prevent search engines from indexing your Preview, use its `workers.dev` URL, which includes an `X-Robots-Tag: noindex` response header.」(developers.cloudflare.com/workers/previews/)。自分では何も足していない | Q-42 に含める |

## 2. Supabase が止まっている・壊れているとき

### 2.1 動き(e2e/supabase-down.spec.ts で確かめた。偽の保存先、パソコンとスマートフォン縦の 24 件すべて合格)

| 場面 | 右下の知らせ「訪問者の追加を読めませんでした」 | 遺伝子のパネル(b0002、初期データにない) | 詳細の欄 | 地図・タグ・初期データ | お気に入り |
|---|---|---|---|---|---|
| 答えが来ない | 8.5 秒で出る | すぐ(0.19 秒。A4 の前は 8.6 秒待った) | 「詳細を読めませんでした。」 | 動く | 動く |
| 503 | 7.5 秒で出る(supabase-js がやり直す) | すぐ(0.18 秒。A4 の前は 7.6 秒) | 同上 | 動く | 動く |
| 540(止まったプロジェクトの例) | すぐ(0.2 秒) | すぐ | 同上 | 動く | 動く |
| 402(使用量の制限。公式 [3]) | すぐ | すぐ | 同上 | 動く | 動く |
| 壊れた JSON | すぐ | すぐ | 同上 | 動く | 動く |
| 空(0 件) | 出ない | すぐ | 「詳細はまだありません。」 | 動く | 動く |

- 初期データの遺伝子(lacZ)の URL は、答えが来なくてもすぐパネルが開く(6 秒未満を確かめた)。
- ページの例外は、どの場面でも出ない。
- **A4(要作業・あると良い)**: 初期データにない遺伝子の URL は、訪問者の追加を読み終えるまで探し直さない(src/map/MapView.tsx の resolveMissingGene が visitorsReady を待つ)。そのため、答えが来ないときは 8 秒ほど地図だけが出る。直すなら、周辺の遺伝子のファイルで見つかればすぐ開き、訪問者の追加は待たない。 **2026-12-14 に直した(SPEC.md Q-47)。**

### 2.2 Q-21: Free のまま毎日の疎通か、Pro か

公式で確かめたこと(2026-12-10):

- Free は「1週間使われないと止まる」: 「Free projects are paused after 1 week of inactivity.」(supabase.com/pricing)、「We may pause applications on the Free Plan that exhibit low activity in a 7-day period」(supabase.com/docs/guides/deployment/going-into-prod)。
- **何が「使う」に入るかは、公式に書いていない(未確認)**。毎日の読み込み1回で止まらないかは、試して確かめる。
- Free にはダウンロードできる自動バックアップがない。「We automatically back up all Pro, Team, and Enterprise Plan projects on a daily basis.」「We recommend that free tier plan projects regularly export their data using the Supabase CLI db dump command」(supabase.com/docs/guides/platform/backups)。
- GitHub Actions の定期実行は、public のリポジトリで60日活動がないと止まる。「In a public repository, scheduled workflows are automatically disabled when no repository activity has occurred in 60 days.」(docs.github.com … events-that-trigger-workflows)。
- 失敗の知らせ: 「Notifications for scheduled workflows are sent to the user who initially created the workflow.」(docs.github.com … notifications-for-workflow-runs)。メールか web かは、本人の通知の設定による。最短の間隔は 5 分。

**決定(Q-21)**: Free のまま、GitHub Actions で毎日1回読む(.github/workflows/supabase-ping.yml)。確かめ方は 8節。

### 2.3 転送量(egress)と読み込みの重さ

**(a) 1セッションあたり Supabase から届く量(本番で実測)**

- 方法: 本番の workers.dev を Playwright(Chromium)で開き、CDP の `Network.loadingFinished` の `encodedDataLength`(圧縮後の大きさ。応答のヘッダを含む)を、`*.supabase.co` への要求について足した。公開用のキーで読むだけ。キャッシュは切った。スクリプトは記録用に残していない(下の数を出したときの条件はここに書いたとおり)。
- 結果:

| 読むもの | いつ | 大きさ |
|---|---|---|
| 訪問者の追加の一覧(visitor_genes) | ページを開くたびに1回 | 1,444〜1,445 バイト(今は0件。ヘッダが大半) |
| 全遺伝子の詳細(gene_annotation_fields) | 遺伝子のパネルを開くたびに1回 | lacZ 1,426 / thrA 2,717 / dnaA 1,425 / gyrB 3,522 / dnaK 3,024 バイト(平均 約 2.4 KB) |
| CORS の事前確認(OPTIONS) | 上と同じ回数 | 本文なし |

- 1セッションの見積もり: 「一覧 1回 + パネル n 個」で **1.4 KB + 2.4 KB × n**。パネル 10 個で約 26 KB、50 個で約 123 KB。

**(b) Free の月 5 GB で何セッションまで足りるか**

- Free の枠: 「5 GB egress」「5 GB cached egress」(supabase.com/pricing、supabase.com/docs/guides/platform/manage-your-usage/egress の表「Free 5 GB / 5 GB」)。データベースの API の応答は「Database Egress」として数える(同じページ)。
- 目安: パネル 10 個のセッションで **約 20 万セッション/月**、パネル 50 個の重いセッションで約 4 万セッション/月。今の公開の規模では余裕がある。
- 注意: タスク6で訪問者の追加が増えると、一覧(visitor_genes)が毎回全部届く。1行 300〜400 バイトとして、1,000 行で 1セッションあたり 0.3〜0.4 MB 増え、5 GB は約 1.3〜1.7 万セッションになる。タスク6の計画で、読み方(株ごとに分ける・キャッシュ)を決める。
- 超えたとき(公式): 「When you are exceeding your quotas while being on a Free Plan … you will get a notification to your billing email address and put under a grace period.」(manage-your-usage/egress)。猶予のあとの制限は「Pausing projects」「Switching databases to read-only mode」「Responding with a 402 status code for all API requests」など(supabase.com/docs/guides/platform/billing-faq の Fair Use Policy)。制限は次の請求期間の始めに解ける。402 のときの画面の動きは 2.1 の表のとおり(地図は動く)。

**(c) 本番の最初の表示(3回ずつ測った。キャッシュなし)**

- 方法: 上と同じく Playwright + CDP。`Network.emulateNetworkConditions` で回線を、`Emulation.setCPUThrottlingRate` で CPU を絞る。「最初の表示」は、地図の最初の描画(キャンバスの `data-camera` が付く)まで。
- 回線の条件: 4G 相当 = 往復 150 ms・下り 1.6 Mbps(Lighthouse の「Slow 4G」と同じ)。遅い 3G = 往復 2,000 ms・下り 400 kbps(DevTools の「Slow 3G」と同じ)。

| 条件 | 最初の描画 | 最初の転送量 | 3秒以内 |
|---|---|---|---|
| パソコン・絞りなし(データセンターの回線) | 234〜353 ms | 約 220 KB(要求 6) | ○ |
| パソコン・4G | 1,170〜1,232 ms | 約 220 KB | ○ |
| スマートフォン・4G・CPU 1/4 | 1,497〜1,650 ms | 約 220 KB | ○ |
| スマートフォン・4G・CPU 1/6(低い性能の端末の目安) | 1,858〜2,256 ms(遺伝子の URL は 2,013〜2,222 ms) | 220 KB(遺伝子の URL は 293 KB) | ○ |
| スマートフォン・遅い 3G・CPU 1/4 | 7,657〜7,734 ms | 約 160 KB(描画までの分) | ×(A6) |

- 最初に読むもの: index.html 274 B、JS 148.5 KB(br)、CSS 4.3 KB(br)、タグの索引など。supabase-js は最初の描画のあとで読む。
- SPEC.md の「一般的な回線で3秒以内」は、4G 相当なら満たす。遅い 3G は満たさない(A6。あると良い)。

**(d) キャッシュの設定**

- 今の本番: どのファイルも `cache-control: public, max-age=0, must-revalidate`(ETag で確かめ直す。公式 [2] の既定と同じ)。ハッシュ付きの assets も毎回確かめ直している。
- **入れた(Q-42)**: `/assets/*` だけ `Cache-Control: public, max-age=31536000, immutable`。index.html・`/tags/*`・`/neighbors/*` は既定のまま(毎回確かめ直すので、更新にすぐ追従する)。公式 [2] の注意: 同じ見出しを2つの規則で付けると値がつながって矛盾するので、`/assets/*` 以外には Cache-Control を書かない。

## 3. 出典・ライセンス・プライバシー

| 項目 | 状態 | 時期 | 根拠 | Q |
|---|---|---|---|---|
| NCBI・UniProt・GO の表示 | 済み | 必須 | src/Credits.tsx に節がある(右下「出典とライセンス」) | — |
| BacDive の表示 | **済み(A1)** | 必須 | 体の形の語(src/model/shapes.ts、data/bacdive-cell-shapes.json)に使っているが、Credits に節がない。公式: 「This work is licensed under a Creative Commons Attribution 4.0 International License.」、論文の引用を求めている(「BacDive in 2025: the core database for prokaryotic strain data」Nucleic Acids Research, database issue 2025)(bacdive.dsmz.de/about) | — |
| お気に入り・メモの保存先 | 済み | 必須 | localStorage だけ。外へ送らないことは e2e/favorites.spec.ts が全通信を記録して確かめている | — |
| Cookie・解析 | 済み | 必須 | src に Cookie・解析の呼び出しはない。外への通信は自分と Supabase だけ(e2e と、2.3 の計測で確かめた) | — |
| 通信の記録(IP など) | **済み(説明に書いた)** | 必須 | Cloudflare: Workers Logs は新しい Worker で既定で有効、保存は最長 7 日、「Logs can retain client IP addresses in headers such as cf-connecting-ip」(developers.cloudflare.com/workers/observability/logs/workers-logs/)。wrangler.jsonc に observability の設定はない(静的アセットだけの要求が記録されるかは未確認)。Supabase も API の記録を持つ(egress のページで「API Gateway events」の記録に触れている) | Q-44 |
| プライバシーの説明 | **済み** | 必須 | 「出典とライセンス」の窓に「プライバシー」の節: お気に入りとメモはこのブラウザ(localStorage)だけで外へ送らない、Cookie と解析は使わない、Cloudflare と Supabase は通信の記録(IP アドレスなど)を持ちうる | Q-44 |

## 4. 窓口

| 項目 | 状態 | 時期 | 根拠 | Q |
|---|---|---|---|---|
| 連絡・誤りの窓口 | **済み** | 必須 | 「出典とライセンス」の窓の最初の節「このサイトについて・連絡先」: 説明・GitHub Issues へのリンク(新しいタブ)・「書き込むには GitHub のアカウントが要ります。書いた内容とアカウント名は、誰でも見られる形で公開されます。」。はじめは右下に別のリンク「このサイトについて」を足したが、右下の行が 184px → 293px に広がり、幅 412px 以下の株の視点で縮尺と重なった(e2e/layout.spec.ts)。写真で案を比べ、ユーザーが窓の中に置く案を選んだ(2026-12-10) | Q-43 |

## 5. 見た目の基本

| 項目 | 状態 | 時期 | 根拠 | Q |
|---|---|---|---|---|
| タイトル | **済み** | 必須 | 「(仮)」を外した | Q-40 |
| description | **済み** | 必須 | 1節のとおり | Q-45 |
| favicon | **済み** | あると良い | 自分で描いた SVG(assets-src/icon.svg)から favicon.svg・favicon.ico(32px)・apple-touch-icon.png(180px)を作る(scripts/make-icons.ts) | Q-45 |
| OGP(共有したときの見え方) | **済み** | あると良い | og:title・og:description・og:image(og.png、1200×630、自分で描いた絵で文字なし)・twitter:card。og:image は絶対 URL(1節の独自ドメインの注意) | Q-45 |
| robots.txt | **済み** | あると良い | public/robots.txt(全部許可、サイトマップなし)。それまでの本番の `/robots.txt` は Cloudflare が付けたもので、以下は調べたときの記録 | 本番の `/robots.txt` は 200 で 1,248 バイト。Cloudflare が付ける「content signals」の説明のコメントだけで、規則はない(自分では置いていない) | Q-45 |
| 404 ページ | **済み** | あると良い | public/404.html(自分の CSS だけ、トップへのリンク、noindex)と wrangler.jsonc の `not_found_handling: "404-page"`。**ブランチのプレビュー(c90833e)で確かめたこと**: 知らないパス(`/nai`)は 404 になるが、本文は Cloudflare の「Not found」(9 バイト)で、404.html は出なかった(`/404` を開くと 404.html は 200 で出る。ヘッダ・`/assets/*` のキャッシュは付いていた)。設定は公式の説明どおり(`assets` は最上位に置く。developers.cloudflare.com/workers/previews/configuration/)で、プレビューで効かない理由はここからは分からない。**本番(マージ後)で、6.3 の 16 の行で確かめる**。以下は調べたときの記録 | 知らないパスは 404 で本文は空(真っ白)。公式: `not_found_handling: "404-page"` で一番近い 404.html を 404 で返す(developers.cloudflare.com/workers/static-assets/routing/static-site-generation/)。変えると wrangler.jsonc も変わる | Q-45 |
| README(公開向け) | **済み** | あると良い | README.md: 何のサイトか・収録した株・データの出典・連絡先・プライバシー・動かし方 | Q-45 |

## 6. 品質

### 6.1 Firefox・WebKit(Playwright 1.63、既存の e2e を1回)

- 方法: 既存の playwright.config.ts の設定を使い、projects だけを Firefox(Desktop Firefox)・WebKit(Desktop Safari)・WebKit(iPhone 14)に差し替えた一時の設定で流した(リポジトリには足していない)。
- 結果: 合格 473・不合格 45・対象外 262(パソコン専用・スマートフォン専用など)。

| エンジン | 合格 | 不合格 | 不合格の内訳 |
|---|---|---|---|
| Firefox(パソコン) | 162 | 11 | 9 件は同じ原因: **「探す」を Esc で閉じると探す文字が消える(A3)**。Firefox は `type="search"` の欄で Esc を押すと中身を消すため。1 件は smoke(届かない偽の保存先へのエラーの文言が Chrome と違う。テストの側)。1 件は l1 のテスト専用ページで、文字の幅の違いで名前が2つ置けない |
| WebKit(パソコン) | 168 | 5 | smoke(同上、テストの側)。アニメーション中に止める場面2件(止まったあと 6〜10 px 動いた)。名前を押す場面2件(文字の幅の違いで、押す名前が別の所に置かれた) |
| WebKit(iPhone) | 143 | 29 | 23 件はテストの道具の制限(タッチを CDP で送る・`mouse.wheel` が使えない。Chromium 専用の手段)。smoke(同上)。5 件は名前の置き場の違い・タイミング |

- 判断: 公開を止める不具合は見つからなかった。A3(Firefox の Esc)は直すと良い。ほかは実機の手順表(6.3)で確かめる(A7)。
- **2026-12-10 A3 を直したあと**: 前回 Firefox で落ちた 11 件を、同じ一時の設定(Firefox)で流し直した。**11 件すべて合格**(Esc が原因だった 9 件に加え、前回は別の原因とした smoke と l1 も今回は通った。この2件は揺れの可能性があり、実機の手順表で見る)。

### 6.2 使いやすさ(axe-core 4.14.1、本番、パソコンとスマートフォン縦の 8 場面)

| 指摘 | 重さ | 中身 | 扱い |
|---|---|---|---|
| color-contrast | serious | 右下の版の文字(`#9ca3af` on 白、2.53:1)。「探す」の候補を選んだ行の灰色の文字(`#6b7280` on `#eff6ff`、4.44:1) | **済み(A5)**。下の表 |
| label-content-name-mismatch | serious | 詳細パネルの UniProt のリンクで、見える文字が読み上げの名前に入っていない | **済み(A5)**。名前を「P00722 立体構造を見る(UniProt、新しいタブ)」の形に |
| landmark-one-main・page-has-heading-one・region | moderate | `<main>` と見出し1がない、部品がランドマークの外 | 地図が全面の作りなので、今は記録だけ |
| 「出典とライセンス」の窓 | — | 指摘なし | — |

**2026-12-10 A5 のあと: 5株の実際の背景で測ったコントラスト**(本番と同じ形のビルド、パソコン 1280×800 とスマートフォン 320×568、一覧・5株の株の視点・遺伝子の視点で、文字を消して後ろの画素を読み、文字の色との比を出した。主な背景 = いちばん多い画素の色、5%点 = 文字の範囲の画素のうち低いほうから 5%)

| 文字 | 色 | 主な背景での比 | 5%点 | 測った背景のうち低いもの |
|---|---|---|---|---|
| 右下の行(版・出典とライセンス) | 直す前 `#6b7280` | 4.63(#f9fafb)・4.83(白) | 4.50〜4.63 | 体の塗りの上: MG1655 4.31・PCC 6803 4.15・枯草菌 4.24・黄色ブドウ球菌 4.50・PCC 7942 4.26(足りない) |
| 右下の行 | **直した後 `#4b5563`** | 7.23(#f9fafb)・7.56(白) | 7.04〜7.56 | 体の塗りの上: MG1655 6.74・PCC 6803 6.48・枯草菌 6.63・黄色ブドウ球菌 7.04・PCC 7942 6.67 |
| 「探す」の候補の灰色(選んでいない行) | 直す前 `#6b7280` | 4.74〜4.83(85% の白ごしの地図) | 3.62〜4.78 | 透けた地図の線(#dddfe1)の上で 3.62 |
| 「探す」の候補の灰色(選んでいない行) | **直した後 `#4b5563`** | 7.41〜7.56 | 5.66〜7.56 | 透けた線の上で 5.66 |
| 「探す」の候補の灰色(選んだ行、背景 #eff6ff) | **直した後 `#4b5563`** | 6.94 | 6.94 | 6.94 |

- 1280×800 の株の視点では、体の縁の線(2px)が右下の行の枠の角を通る(どの株も、線の上の画素だけ 1.0〜1.5)。文字の後ろは主に #f9fafb。
- **もとからの重なり(この作業では直していない)**: 幅 320px の遺伝子の視点で詳細パネル(下のシート)が長いとき、スクロールの途中ではパネルの文字の上に右下の行が重なる(例: 枯草菌の BSU00010 の「位置」の行)。パネルの下の余白(40px)で、下まで送ったときは重ならない。直すなら、狭い画面でパネルが開いている間は右下の行を隠す・パネルの上に置く、など(見た目が変わるので、決めてから)。
- キャンバスの中(地図の絵)は axe では調べられない。地図の上の遺伝子は、読み上げ用の一覧(`ul[aria-label="地図の上の遺伝子"]`)がある。
- 今の e2e が確かめているキーボード操作: Esc(24 か所。窓を閉じる順番・戻る)、← →(隣の菌)、Enter(候補を選ぶ)、Tab、「/」(探すを開く)。読み上げ: aria-pressed・aria-label・role を使う確かめが 11 のファイルにある。

### 6.3 実機で確かめる手順表(ユーザーが Safari・Edge・Firefox で)

各行を、端末ごとに 〇 / × で埋める。× のときは、何が起きたかをひとこと。

| # | 操作 | 期待 | iPhone Safari | Android Chrome | Mac Safari | Windows Edge | Firefox |
|---|---|---|---|---|---|---|---|
| 1 | 本番の URL を開く | 3 秒ほどで細菌の一覧が出る | | | | | |
| 2 | 菌を押す(タップ) | 環へ寄る。画面は切り替わらない | | | | | |
| 3 | ピンチ・ホイールで拡大・縮小、ドラッグで動かす | なめらかに動く。指を離すと止まる | | | | | |
| 4 | 寄る動きの途中で触る | そこで止まり、勝手に動かない | | | | | |
| 5 | 「タグ」→「ラクトース分解」 | lacZ などの名前が出る | | | | | |
| 6 | 遺伝子の名前を押す | 寄って、詳細パネルが開く | | | | | |
| 7 | 「探す」→ lac と入力 → Esc(パソコン) | 窓が閉じ、「lac」の札が残る(Firefox も。A3 を直した) | | | | | |
| 8 | 詳細パネルの ☆ → メモを書く → 再読み込み | ★ とメモが残る | | | | | |
| 9 | ブラウザの「戻る」 | 一つ前の視点に戻る | | | | | |
| 10 | 「次の菌」 | 隣の菌へ移る | | | | | |
| 11 | 右下「出典とライセンス」 | 窓が開き、最初に「このサイトについて・連絡先」、下に BacDive と「プライバシー」の節がある。閉じるボタン・Esc・外側を押すと閉じ、地図は動かない | | | | | |
| 12 | 11 の窓の Issues のリンク | 新しいタブで GitHub の Issues が開く | | | | | |
| 13 | 画面を横向きにする(スマートフォン) | 崩れない | | | | | |
| 14 | ブラウザのタブ | 題が「細菌ゲノム・プラスミド探索ビューア」(「(仮)」なし)で、桿菌の絵のアイコンが出る | | | | | |
| 15 | ホーム画面に追加(スマートフォン) | 桿菌の絵のアイコン | | | | | |
| 16 | 本番の URL のあとに `/nai` を付けて開く | 「ページが見つかりません」とトップへのリンク(真っ白にならない) | | | | | |
| 17 | 本番の URL を SNS やチャットに貼る | 題・説明・絵のカードが出る(出ない場所もある) | | | | | |

## 7. 安全

| 項目 | 状態 | 時期 | 根拠(2026-12-10) |
|---|---|---|---|
| 書き込みが閉じている(データベース) | 済み | 必須 | `npm run test:rls`(本物、公開用のキーで読むだけ): すべて合格。visitor_genes の編集・削除、replicons の変更、gene_annotations への追加、gene_annotation_fields の削除などが、どれも 401(42501)で断られる |
| 書き込みが閉じている(画面) | 済み | 必須 | src に Supabase の insert・upsert・update・delete・rpc の呼び出しはない(grep)。画面に書くボタンもない |
| 依存パッケージ | 済み | 必須 | `npm audit --omit=dev`・`npm audit`: どちらも 0 件 |
| 秘密のキー(履歴) | 済み | 必須 | 全 276 コミットを `git grep` で `sb_secret_…`・`service_role`・JWT の形を探した。当たったのは、見つけるための仕組み(scripts/check-dist.ts、テスト、DESIGN.md の説明)だけ。履歴に入った .env の類は `.env.example` と `.env.production`(公開用の値だけ。ユーザーの決定で入れている) |
| 秘密のキー(配信) | 済み | 必須 | `npm run build`(check-dist): 問題なし。dist を同じ印で探して 0 件。入っているのは公開用のキー(`sb_publishable_…`)だけ |
| 秘密のキーを使わないこと(実行時) | 済み | 必須 | src/model/supabase.ts は `sb_secret_` のキーを断り、保存先なしで動く |

## 8. 運用

| 項目 | 状態 | 時期 | 根拠・手順 | Q |
|---|---|---|---|---|
| ロールバック | 済み(手順あり) | 必須 | Cloudflare のダッシュボードの Deployments で、前の版の「Rollback」(docs/PREVIEW.md)。公式: 最近の 100 版まで、30 日より古い版は消えることがある。戻している間に開かれていたページが新しい版の assets を読みに来ることがある(developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)。データベースはロールバックで戻らない | — |
| 監視 | **済み(毎日の疎通)** | 必須 | .github/workflows/supabase-ping.yml: 毎日 03:23 UTC(日本時間 12:23)と手動。.env.production の URL と公開用のキー(`sb_publishable_` で始まらなければ止まる)で replicons を1行読み、1件の配列でなければ失敗。失敗すると GitHub から知らせが届く(ワークフローを作った人へ)。手元で同じ問い合わせを流して合格を確かめた。**止まらないかの確かめ**: ① Actions の画面で「Supabase ping」を手で1回動かし、緑になる ② 1〜2週間、毎日緑が続く ③ Supabase のダッシュボードでプロジェクトが止まって(paused)いない ④ public のリポジトリは60日活動がないと定期実行が止まるので、2か月に1度は Actions の画面を見る(止まっていたら「Enable workflow」) 2026-12-14 に手で1回動かして緑(答え1件。run 49263631021)。 | Q-21 |
| バックアップ | 決定(タスク6で作る) | 公開後 | v1 は閲覧のみ。初期データと全遺伝子の詳細はリポジトリから作り直せる。訪問者の追加(タスク6)は作り直せないので、タスク6の前に決める 2026-12-14 決定: GitHub Actions が毎日、公開用のキーで読み、Actions の成果物(最長 90 日)に保存する(SPEC.md Q-46・Q-46b)。 | Q-46 |

## 出典(公式のページ。どれも 2026-12-10 に読んだ)

- [1] Cloudflare Workers: Static assets billing and limitations — https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ 「Requests to static assets are free and unlimited.」
- [2] Cloudflare Workers: Headers — https://developers.cloudflare.com/workers/static-assets/headers/ 既定の「Cache-Control: public, max-age=0, must-revalidate」と ETag、`_headers` の書き方(規則は 100 個まで、1 行 2,000 文字まで)、同じ見出しはつながる、`X-Robots-Tag: noindex` の例、セキュリティのヘッダの例
- [3] Supabase: Billing FAQ(Fair Use Policy)— https://supabase.com/docs/guides/platform/billing-faq
- Supabase: Pricing — https://supabase.com/pricing / Egress — https://supabase.com/docs/guides/platform/manage-your-usage/egress / Backups — https://supabase.com/docs/guides/platform/backups / Going into production — https://supabase.com/docs/guides/deployment/going-into-prod
- GitHub: Events that trigger workflows(schedule)— https://docs.github.com/en/actions/writing-workflows/choosing-when-your-workflow-runs/events-that-trigger-workflows / Disabling and enabling a workflow — https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/disabling-and-enabling-a-workflow / Notifications for workflow runs — https://docs.github.com/en/actions/monitoring-and-troubleshooting-workflows/monitoring-workflows/notifications-for-workflow-runs
- Cloudflare: Rollbacks — https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/ / Workers Logs — https://developers.cloudflare.com/workers/observability/logs/workers-logs/ / Static Site Generation and custom 404 pages — https://developers.cloudflare.com/workers/static-assets/routing/static-site-generation/
- BacDive: About — https://bacdive.dsmz.de/about
