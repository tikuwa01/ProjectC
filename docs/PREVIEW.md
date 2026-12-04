# プレビューの公開(Cloudflare Workers の静的アセット)

ユーザーは手元で開発サーバーを動かさず、公開したプレビューをブラウザとスマートフォンで開いて確認する(PLAN.md P2 T1)。

最初は Cloudflare Pages を選んだ(2026-12-03)。しかし、連携の画面が Workers(静的アセット)の Git 連携(Workers Builds)になったため、2026-12-04 にこの形に合わせた。GitHub と連携しておくと、push のたびに Cloudflare が自動でビルドして公開する。
- `main` は本番として公開する。
- ほかのブランチは、ブランチごとのプレビューとして公開する。

連携はユーザーのアカウントで一度だけ行う。Claude はユーザーのアカウントで連携できない。

画面名と値は、Cloudflare の公式ドキュメント(2026-12-04 時点)と、ユーザーが実際に見た画面で確かめた。表記が変わっていたら、次の公式ページを見る。

- Workers Builds: https://developers.cloudflare.com/workers/ci-cd/builds/
- Builds の設定(ビルドの環境変数など): https://developers.cloudflare.com/workers/ci-cd/builds/configuration/
- Build image(Node の版): https://developers.cloudflare.com/workers/ci-cd/builds/build-image/
- Previews(ブランチごとのプレビュー): https://developers.cloudflare.com/workers/previews/
- Wrangler の設定ファイル: https://developers.cloudflare.com/workers/wrangler/configuration/

## 0. リポジトリ側の設定(済み)

リポジトリの直下にある `wrangler.jsonc` で、次を指定している。

| 項目 | 値 | 意味 |
|---|---|---|
| `name` | `projectc` | Worker の名前。URL に入る |
| `compatibility_date` | `2026-12-04` | Workers の実行環境の互換日付(作成した日) |
| `assets.directory` | `./dist` | `npm run build` の出力だけを公開する |
| `workers_dev` | `true` | 本番の `projectc.<サブドメイン>.workers.dev` を有効にする |
| `preview_urls` | `true` | ブランチごとのプレビューのURLを有効にする |
| `previews` | `{}`(空) | プレビューの設定欄。**この欄がないと `npx wrangler preview` が失敗する**(2026-12-04、225f17f のビルドで確認)。中身は空でよい |

- `workers_dev` と `preview_urls` は書かなくても動く。省略したときに出る警告を消すために明示している。
- Worker のコード(`main`)は書いていない。静的なファイルを配るだけなので不要。
- Node の版は `.node-version` で `22` に固定している。Workers Builds の既定は Node 24 だが、版のファイルがあればそれが使われる。

## 1. 一度だけ行う連携(ユーザー)

1. Cloudflare のダッシュボードで **Workers & Pages** → **Create application** を開き、GitHub の連携から `tikuwa01/ProjectC` を選ぶ。
   - 求められたら、GitHub で Cloudflare のアプリを認可し、インストールする。対象のリポジトリには `tikuwa01/ProjectC` を含める。
2. 設定は次のとおり。どれも画面の標準の値のままでよい。

   | 項目 | 値 |
   |---|---|
   | Project / Worker name | `projectc`(`wrangler.jsonc` の `name` と同じにする) |
   | Build command | `npm run build` |
   | Deploy command(`main` のとき) | `npx wrangler deploy` |
   | Preview command(ほかのブランチのとき) | `npx wrangler preview` |
   | Root directory | 空のまま(リポジトリの一番上) |
   | 本番のブランチ | `main` |
   | Environment variables | なし |

3. 保存して、デプロイする。
   - `main` には、まだ `wrangler.jsonc` もアプリも入っていない。そのため、`main` の最初のビルドは失敗することがある。気にしなくてよい。
4. 作業ブランチ(例 `claude/pensive-ritchie-1a59go`)に push があると、プレビューが自動でビルドされる。
   - 連携の直後に一度ビルドしたいときは、ダッシュボードのビルドの一覧から、そのブランチのビルドをやり直す。
   - または、Claude に小さな変更を push するよう頼む。

## 2. URL

- 本番(`main`): `https://projectc.<サブドメイン>.workers.dev`
  - `<サブドメイン>` は、Cloudflare のアカウントごとに決まる workers.dev の名前。
- ブランチごとのプレビュー: `https://<プレビュー名>-projectc.<サブドメイン>.workers.dev`
  - 同じブランチなら、いつも最新の版を指す。
  - プレビュー名はブランチ名から作られる。正確な形は、最初のビルドの後にダッシュボードで確かめる。
- 正確なURLは、次のどこかに出る。
  - ダッシュボードの Worker の画面(ビルドとプレビューの一覧)
  - ビルドのログの最後
  - GitHub の該当コミットのチェック欄

## 3. スマートフォンで開く

- 上のURLを、スマートフォンのブラウザで開く。
  - 自分あてにメッセージで送ると早い。
  - パソコンの Chrome のアドレスバーで「共有 → QR コードを作成」を選び、スマートフォンで読み取ってもよい。
- ホーム画面に追加しておくと、毎回の入力が要らない。

## 4. どの版を見ているかの確かめ方

画面の右下に、小さく `<ブランチ名> @ <コミットの先頭7文字>` が出る。
- Workers Builds がビルド時に渡す `WORKERS_CI_BRANCH` と `WORKERS_CI_COMMIT_SHA` を埋め込んでいる。
- Pages のビルドで動いたときは、`CF_PAGES_*` を使う。

Claude が報告したコミット番号と同じなら、最新の版を見ている。

- 手元の `npm run build` で作ったものは、`local @ dev` と出る。
- 古い版が出るときは、ページを再読み込みする。それでも古ければ、ダッシュボードでビルドが終わったかを確かめる。

## 5. 知っておくこと

- **プレビューのURLは、URLを知っていれば誰でも開ける。**
  - いまのデータに秘密はないので、このままにする。
  - 見られる人を絞りたくなったら、Cloudflare Access の設定が別に要る。
- **配信ファイルの確認(漏洩ガード)**: `npm run build` の最後に `scripts/check-dist.ts` が、`dist/` に次のものが入っていないかを確かめる(DESIGN.md 4.7・7.5)。
  - 全遺伝子のファイル(ファイル名 `NC_000913.3.genes`、初期20個にない b番号 `"b0001"`)
  - テスト専用のデータ(`test-fictional-plasmid-strain`、`tests/fixtures`)

  見つかるとビルドが失敗し、Deploy command も Preview command も動かない。そのため、その版は公開されない。
- **Node の版**: ビルドのログの最初のほうに、使われた Node の版が出る。最初のビルドで 22 になっているかを確かめる(2026-12-04 の確認では 22.23)。違っていたら、ビルドの環境変数に `NODE_VERSION` = `22` を足す。
- **wrangler**: このリポジトリの依存には入れない(2026-12-04 ユーザーの判断)。ビルド環境の `npx wrangler ...` が、その場で取得して使う。
- **本番の公開先**: P3 までに決める。この Workers の構成が第一候補(SPEC.md 6章)。

## 6. 実機での確認の手順(P2 T3〜)

まず右下の表示が、最新のコミットになっていることを確かめる。

**パソコン(Chrome などのブラウザ)**
1. 開いたとき、3匹(MG1655 と灰色の「準備中」2つ)が画面に収まっている。MG1655 の中に環が見える。
2. ドラッグで、地図が手に吸い付くように動く。
3. ホイール(またはトラックパッドのピンチ)で、カーソルの位置を中心に拡大・縮小する。ダブルクリックで2倍に拡大する。
4. MG1655 の環の線の上で拡大を続けると、線が細く滑らかなまま大きくなる。途中で欠けたり、ガタガタになったり、消えたりしない。
   - 深く拡大すると、カーソルがわずかに線から外れているだけで、線が画面の外へ流れていく。その場合はドラッグで線を画面に戻してから続ける(これは正しい動き)。
5. 灰色の枠にマウスを乗せる(またはクリックする)と、「この細菌のデータは準備中です」が出て、少しして消える。
6. ウィンドウの大きさを変えても、地図が崩れない。

**スマートフォン(タッチ操作)**
1. 開いたとき、3匹が画面に収まっている。縦向き・横向きの両方で確かめる。
2. 1本指でなぞると、地図が動く。ページ全体がスクロールしたり、引っ張って再読み込みになったりしない。
3. 2本指のピンチで、指の間を中心に拡大・縮小する。ページ全体(文字や右下の表示)は拡大されない。
4. ダブルタップで2倍に拡大する。
5. 環の線の上で何度もピンチして拡大しても、線が崩れない(線が画面の外へ流れたら、なぞって戻す)。
6. 灰色の枠をタップすると、「この細菌のデータは準備中です」が出る。なぞった後には出ない。
7. iPhone(Safari)があれば、それでも試す。この作業環境の自動テストは Chromium だけなので、Safari は実機でしか確かめられない。

結果は「OK」か、問題があれば機種・ブラウザと、どの番号で何が起きたかを Claude に伝える。
