# 細菌ゲノム・プラスミド探索ビューア

細菌の環状DNAとプラスミドに、地図のようにズームインして、遺伝子とタンパク質を探せるビューアです。細菌の一覧から環状DNA、遺伝子まで、画面を切り替えずに寄っていけます。

- サイト: https://projectc.tikuwaman-www.workers.dev/
- 「探す」の窓の「遺伝子を追加・補足する」から、だれでも(ログインなしで)遺伝子を足したり、補足を書いたりできます(送り口は Cloudflare Worker の `/api`。docs/DESIGN.md 5.3)。

## 収録している株

| 株 | 番号(NCBI RefSeq) |
|---|---|
| 大腸菌 *Escherichia coli* K-12 MG1655 | NC_000913.3 |
| *Synechocystis* sp. PCC 6803(染色体とプラスミド4本) | NC_000911.1 ほか |
| 枯草菌 *Bacillus subtilis* 168 | NC_000964.3 |
| 黄色ブドウ球菌 *Staphylococcus aureus* NCTC 8325 | NC_007795.1 |
| *Synechococcus elongatus* PCC 7942(染色体と pANL) | NC_007604.1・NC_007595.1 |

## データの出典とライセンス

くわしくは、サイトの右下「出典とライセンス」と docs/DATA_SOURCES.md にあります。

- **NCBI RefSeq**: 遺伝子の位置・名前・別名・産物名(E-utilities で取得)
- **UniProt**(CC BY 4.0): タンパク質名・機能・キーワード。日本語の要約と役割タグは、このサイトが加工したもの
- **Gene Ontology**(CC BY 4.0): UniProt の項目に載っている GO の注釈を、役割タグの穴埋めに使用
- **BacDive**(CC BY 4.0): 株の体の形の照合に使用(弧菌・らせん菌の型は、分類学・文献を根拠にした)

灰色の遺伝子の詳細は自動で集めたもので、このサイトが正しさを確かめたものではありません。

## 誤りの連絡・要望

[Issues](https://github.com/tikuwa01/ProjectC/issues) に書いてください。書き込むには GitHub のアカウントが要ります。書いた内容とアカウント名は公開されます。

## プライバシー

- お気に入りとメモは、ブラウザ(localStorage)だけに保存し、サイトの外へは送りません。
- Cookie と、アクセス解析は使っていません。
- 配信の Cloudflare と、データの保存先の Supabase は、通信の記録(IP アドレスなど)を持つことがあります。

## 動かし方

Node.js が要ります(開発では Node.js 22 を使っています)。

```bash
npm install
npm run dev        # 開発サーバー
npm test           # 単体テスト(Vitest)
npm run build      # 型チェック → ビルド → 配信ファイルの確認(出力は dist/)
npm run test:e2e   # 画面のテスト(Playwright)
```

保存先(Supabase)の公開の値は `.env.production` にあります(画面を開いた人のブラウザに配られる、公開の値です)。秘密のキーはリポジトリに置きません。

仕様は SPEC.md、設計は docs/DESIGN.md、進み具合は PROGRESS.md にあります。
