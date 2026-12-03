# プレビューの公開(Cloudflare Pages)

ユーザーは手元で開発サーバーを動かさず、公開したプレビューをブラウザとスマートフォンで開いて確認する(PLAN.md P2 T1、2026-12-03 にユーザーが Cloudflare Pages を選択)。

GitHub と連携しておくと、push のたびに Cloudflare が自動でビルドし、ブランチごとのURLで公開する。連携はユーザーのアカウントで一度だけ行う(Claude はユーザーのアカウントで連携できない)。

手順の画面名は、Cloudflare の公式ドキュメント(2026-12-03 時点)で確かめたもの。ダッシュボードの表記が変わっていたら、公式の「Git integration guide」を見る。

- Git integration guide: https://developers.cloudflare.com/pages/get-started/git-integration/
- GitHub integration: https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/
- Preview deployments: https://developers.cloudflare.com/pages/configuration/preview-deployments/
- Build image(Node の版): https://developers.cloudflare.com/pages/configuration/build-image/
- Build configuration(ビルド時の環境変数): https://developers.cloudflare.com/pages/configuration/build-configuration/

## 1. 一度だけ行う連携(ユーザー)

1. Cloudflare のダッシュボードにログインする(アカウントがなければ無料で作る)。
2. **Workers & Pages** を開き、**Create application** → **Pages** → **Connect to Git** を選ぶ。
   - Workers の作成画面ではなく、**Pages** を選ぶこと(Workers は手順が別)。
   - 「Upload assets(直接アップロード)」で作ったプロジェクトには、あとから Git 連携を足せない。必ず Connect to Git で作る。
3. **GitHub** を選び、求められたら GitHub で Cloudflare のアプリを認可(Authorize)し、インストール(Install)する。インストールのとき、対象のリポジトリに `tikuwa01/ProjectC` を含める(非公開リポジトリでも使える)。
4. リポジトリ一覧から `tikuwa01/ProjectC` を選ぶ。
5. ビルドの設定:

   | 項目 | 値 |
   |---|---|
   | Project name | 好きな名前(例 `projectc`)。URL の `<project>.pages.dev` になる |
   | Production branch | `main` |
   | Framework preset | None(または Vite。下の3項目が同じならどちらでもよい) |
   | Build command | `npm run build` |
   | Build output directory | `dist` |
   | Root directory | 空のまま(リポジトリの一番上) |
   | Environment variables | なし(Node の版はリポジトリの `.node-version` で 22 を指定済み) |

6. **Save and Deploy** を押す。
   - 本番ブランチ `main` には、まだアプリが入っていない(このブランチの内容が main に入るまで)。そのため、最初の `main` のビルドは失敗するか空になることがある。気にしなくてよい。
7. プロジェクトの **Settings** → **Builds & deployments**(表記は変わることがある)で、プレビューのブランチが「All non-Production branches(本番以外の全ブランチ)」になっていることを確かめる(初期値)。
8. 作業ブランチ(例 `claude/pensive-ritchie-1a59go`)に新しい push があると、自動でプレビューがビルドされる。連携の直後に一度ビルドしたいときは、Claude に「空でない小さな変更を push して」と頼むか、ダッシュボードの **Deployments** から該当ブランチを再実行する。

## 2. プレビューのURL

- ブランチごとの別名(いつも、そのブランチの最新のコミットを指す):
  `https://<ブランチ名>.<project>.pages.dev`
  - ブランチ名は小文字になり、英数字以外は `-` に置き換わる。
  - 例: `claude/pensive-ritchie-1a59go` → `https://claude-pensive-ritchie-1a59go.<project>.pages.dev`
- コミットごとのURL: `https://<8桁ほどの英数字>.<project>.pages.dev`(その版にずっと固定)
- 本番(`main`): `https://<project>.pages.dev`
- 正確なURLは、ダッシュボードの **Deployments** の一覧に出る。GitHub の該当コミットのチェック欄にも出る。

## 3. スマートフォンで開く

- 上のURLを、スマートフォンのブラウザで開く。自分あてにメッセージで送るか、パソコンの Chrome のアドレスバーの QR コード(共有 → QR コードを作成)で読み取ると早い。
- ホーム画面に追加しておくと、毎回の入力が要らない(ブランチの別名のURLは、同じブランチなら変わらない)。

## 4. どの版を見ているかの確かめ方

画面の右下に、小さく `<ブランチ名> @ <コミットの先頭7文字>` が出る(Cloudflare のビルドが渡す `CF_PAGES_BRANCH` と `CF_PAGES_COMMIT_SHA` を、ビルド時に埋め込んでいる)。Claude が報告したコミット番号と同じなら、最新の版を見ている。

- 手元(このリポジトリの `npm run build`)で作ったものは `local @ dev` と出る。
- 古い版が出るときは、ページを再読み込みする。それでも古ければ、ダッシュボードでビルドが終わったかを確かめる。

## 5. 知っておくこと

- **プレビューのURLは誰でも開ける**(URLを知っていれば)。いまのデータに秘密はないので、そのままにする。見られる人を絞りたくなったら、Cloudflare Access(Zero Trust)の設定が別に要る。
- 無料プランの制限(2026-12-03 時点の公式の制限ページ): ビルドは月500回まで、同時に1件、1回20分まで、1サイト2万ファイルまで。このプロジェクトの使い方なら足りる見込み。
- Node の版は `.node-version`(`22`)で指定している。ビルドのログの最初のほうに使われた Node の版が出るので、最初のビルドで 22 になっていることを確かめる。違っていたら、ダッシュボードの環境変数に `NODE_VERSION` = `22` を足す。
- ビルドでは `npm run build` の中で、配信ファイルに全遺伝子のファイルやテスト専用のデータが混ざっていないかを確かめている(`scripts/check-dist.ts`、DESIGN.md 4.7・7.5)。混ざっているとビルドが失敗し、その版は公開されない。
- 本番の公開先は P3 までに決める(同じ Cloudflare Pages が第一候補。SPEC.md 6章)。
