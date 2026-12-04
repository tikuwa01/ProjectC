# ProjectC — CLAUDE.md

## このプロジェクト
「細菌ゲノム・プラスミド探索ビューア(仮)」。細菌の環状DNAやプラスミドにズームインして、遺伝子やタンパク質を直感的に探索できるマップ型ビューアのWebサイトを作る。

- 最初のサンプル株は E. coli K-12 MG1655。初期遺伝子は20個。
- コア体験は「画面遷移のない地続きズーム」(細菌一覧 → 環状DNA/プラスミド → 遺伝子)。
- 訪問者が遺伝子を追加でき、追加分は全員で共有して残る。そのためバックエンド/データベースを含む構成にする。

あなた(Claude Code)の役割は、システム設計と実装。ユーザーは依頼者で、仕様の最終決定者。

## 最初に読むもの
- SPEC.md: 仕様の正本。実装の前に必ず読む。
- PROGRESS.md: 今どこまで進んだか、次に何をするか。作業の最初に読む。
- PLAN.md: フェーズごとの計画と、完了の定義。
- docs/WORKFLOW.md: 進め方と、mdファイルの使い方。新しい作業を始めるときや迷ったときに読む(自動では読み込まれない)。
- data/: 参照データ。必要なときだけ開く。まとめて読み込まない。

## ルール
1. 実装の前に plan mode で調べて計画を立て、ユーザーの承認を得る。小さな修正(目安は3ファイル未満)は省いてよい。
2. SPEC.md にない判断は勝手に決めない。SPEC.md の「未決事項」に追記して、ユーザーに質問する。
3. 仕様を変えるときは、先に SPEC.md を更新し、変更履歴に1行足す。
4. 1つのセッションでは1つのタスクだけ行う。終わったら PROGRESS.md を更新する。
5. 「完了」と言う前に、テスト・lint・ビルドを実行して、結果を確認する。
6. 秘密情報(APIキーなど)はコミットしない。.env に置く。
7. 外部由来のデータ(UniProt ID、座標など)は、出典で照合してから data/ に入れる。照合していないものは unchecked と明記する。
8. このファイルは短く保つ。長い説明は docs/ に書き、ここからはファイル名で指す。

## コマンド
- テスト: `npm test`(Vitest)
- 型チェック: `npm run typecheck`
- lint・整形の確認: `npm run lint`(ESLint と Prettier)
- 遺伝子データの取得: `npm run fetch-genes -- <accession> [--curated data/genes_initial.json] [--offline]`、株ごとは `npm run fetch-genes -- --strain <株の id> [--curated <初期データ>] [--offline]`(docs/DESIGN.md 7章・7.10)
- 開発サーバー: `npm run dev`(Vite)
- ビルド: `npm run build`(型チェック → vite build → 配信ファイルに全遺伝子・テスト専用データが混ざっていないかの確認。出力は dist/)
- ビルド結果を手元で配る: `npm run preview`
- 画面のテスト: `npm run test:e2e`(Playwright。ビルドしてパソコンとスマートフォンの画面サイズで試す)
- 性能の測定: `npm run perf`(最初の表示とパン・ズームのなめらかさ。結果は docs/PERFORMANCE.md)
- プレビューの公開: push すると Cloudflare Workers(静的アセット、wrangler.jsonc)が自動で公開する(docs/PREVIEW.md)
