# タスク6-1 の準備(ユーザーが行う作業)

遺伝子を追加・補足するフォーム(SPEC.md 6章、docs/DESIGN.md 5.3)を本番で動かすための手順です。
1〜3 が済むまで、本番のフォームは「準備中です。まだ送れません」と出るだけで、ほかの動きは変わりません。

**秘密の値(Turnstile のシークレットキー・合言葉)は、チャット・リポジトリ・Issues に書かないでください。** Cloudflare の画面に直接入れます。

## 1. Turnstile のウィジェットを作る(Cloudflare のダッシュボード)
1. Cloudflare のダッシュボード → 左の「Turnstile」→「ウィジェットを追加」(Add widget)。
2. 名前: `projectc`(何でもよい)。
3. ホスト名: `tikuwaman-www.workers.dev`(本番とブランチのプレビューの両方で使うため。下の階層のホストも含まれる)。
4. ウィジェットのモード: **Managed**(管理)。事前クリアランスは「いいえ」のまま。
5. 作ると「サイトキー」と「シークレットキー」が出ます。
   - **サイトキー**(`0x4AAAA…` の形)は公開してよい値です。チャットで Claude に教えてください。wrangler.jsonc の `TURNSTILE_SITE_KEY` に入れて push します。
   - **シークレットキー**は次の 3 で Worker の秘密に入れます。

## 2. 新しい SQL を流す(Supabase のダッシュボード)
1. GitHub の main で `supabase/migrations/20261215000000_task6_submit.sql` を開き、「Raw」を押して全部コピーする。
2. Supabase のダッシュボード → SQL Editor → 新しいクエリに貼り付けて Run。
3. 最後の表の `SUBMIT_TOKEN(チャットに書かない)` の欄に、64文字の英数字(合言葉)が **一度だけ** 出ます。次の 3 で使うので、その画面を開いたままにします。
   - 何度流しても同じ結果になります。2回目からは合言葉は出ず「(作成済み…)」と出ます。
   - 合言葉を失くしたときや作り直したいときは、SQL Editor で `select private.issue_submit_token(true);` を流すと新しい合言葉が出ます(Cloudflare の値も入れ替えます)。
   - 2026-12-15 の Q-54 の変更(訪問者の遺伝子にも補足を書ける)は、このファイルに入っています。前の版をもう流していても、main の最新のこのファイルをもう一度流せば足ります(合言葉は変わりません)。

## 3. Worker の秘密を入れる(Cloudflare のダッシュボード)
1. Cloudflare のダッシュボード → Workers & Pages → `projectc` → 設定(Settings)→ 変数とシークレット(Variables and Secrets)。
2. 「追加」で、種類を **シークレット**(Secret)にして、次の2つを入れて保存(デプロイ)する。

| 名前 | 値 |
|---|---|
| `TURNSTILE_SECRET_KEY` | 1 のシークレットキー |
| `SUBMIT_TOKEN` | 2 の合言葉(64文字) |

- `SUPABASE_URL`・`SUPABASE_PUBLISHABLE_KEY`・`WRITE_HOST`・`TURNSTILE_SITE_KEY` は wrangler.jsonc に書いてあるので、画面では入れません(画面で入れても、次の push で wrangler.jsonc の値に戻ります)。

## 4. 確かめる
1. Claude に「済んだ」と伝える。Claude が `npm run test:rls`(合言葉なしでは書けないこと)と、本番の `/api/status` が `ready: true` になることを確かめます。
2. 本番で1件だけ試しに送る(例: 補足を書く → 「テスト」)。詳細パネルに「訪問者の補足・未確認」で出ることを確かめる。
3. 試しの1件は、Supabase のダッシュボード → Table Editor → `visitor_notes`(新しい遺伝子なら `visitor_genes`)で、その行の `hidden` を true にするか、行を消す。

## 管理(Q-48)
- 荒らしや誤りは、Table Editor で `visitor_genes`・`visitor_notes` の `hidden` を true にすると、だれにも見えなくなります。
- 回数の記録(`private.submit_log`)は2日で自動で消えます。IP そのものは残りません。
