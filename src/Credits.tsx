// 出典とライセンス(docs/DATA_SOURCES.md 3章、SPEC.md 7章)、このサイトについて・窓口(SPEC.md 6章 Q-43)、プライバシー(Q-44)。
// 画面の右下のリンクから開く。窓口は右下の行に足すと狭い画面で縮尺と重なるため、この窓の最初に置く(2026-12-10 ユーザー決定)。
// 文言は DATA_SOURCES.md のとおり。UniProt の免責は原文(英語)をそのまま載せる(rest.uniprot.org/help/license、2024-12-18)。

import { useRef } from "react";

export const ISSUES_URL = "https://github.com/tikuwa01/ProjectC/issues";

const UNIPROT_RELEASE = "2026_04";

export function Credits() {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="credits-link"
        data-testid="credits-open"
        onClick={() => ref.current?.showModal()}
      >
        出典とライセンス
      </button>
      <dialog
        ref={ref}
        className="credits"
        data-testid="credits"
        aria-labelledby="credits-title"
        onClick={(e) => {
          // 外側(背景)を押したら閉じる
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="credits-body">
          <h2 id="credits-title">出典とライセンス</h2>

          <h3 data-testid="about">このサイトについて・連絡先</h3>
          <p>
            細菌の環状DNAとプラスミドに、地図のようにズームインして、遺伝子とタンパク質を探せるビューアです。「探す」の窓の「遺伝子を追加・補足する」から、だれでも(ログインなしで)遺伝子を足したり、補足を書いたりできます。足した内容は「訪問者の追加・未確認」として、すぐ全員に見えます。
          </p>
          <p>
            誤りに気づいたときや要望は、GitHub の Issues に書いてください:{" "}
            <a href={ISSUES_URL} target="_blank" rel="noreferrer" data-testid="about-issues">
              github.com/tikuwa01/ProjectC/issues
            </a>
          </p>
          <p data-testid="about-account-note">
            書き込むには GitHub のアカウントが要ります。書いた内容とアカウント名は、誰でも見られる形で公開されます。
          </p>

          <h3>データの出典</h3>
          <p>
            灰色の遺伝子の詳細(自動収集・未確認)は、次のデータベースの内容を写し、要約したものです。このサイトが正しさを確かめたものではありません。日本語の要約は自動で作ったもの(加工あり)で、詳細パネルの「原文を見る」で元の文と比べられます。
          </p>

          <h3>UniProt</h3>
          <ul>
            <li>
              作った人: UniProt Consortium。リリース {UNIPROT_RELEASE}{" "}
              を使用。項目ごとの番号は詳細パネルの出典にあります。
            </li>
            <li>
              ライセンス:{" "}
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
                CC BY 4.0
              </a>
              (データベースの著作権のある部分すべて)。日本語の要約と役割タグは、このサイトが加工したものです。
            </li>
            <li>
              元へのリンク:{" "}
              <a href="https://www.uniprot.org/" target="_blank" rel="noreferrer">
                www.uniprot.org
              </a>
              、
              <a href="https://www.uniprot.org/help/license" target="_blank" rel="noreferrer">
                License &amp; disclaimer
              </a>
            </li>
            <li>
              免責(要約):
              データの正しさは保証されず、利用による損害の責任は負われません。一部のデータには特許などの権利がある場合があり、無制限の利用許可は出せません。医学・遺伝の情報は研究・教育・情報提供のためのもので、医療の助言の代わりではありません。
            </li>
          </ul>
          <blockquote lang="en" data-testid="credits-uniprot-disclaimer">
            We make no warranties regarding the correctness of the data, and disclaim liability for damages resulting
            from its use. We cannot provide unrestricted permission regarding the use of the data, as some data may be
            covered by patents or other rights.
            <br />
            Any medical or genetic information is provided for research, educational and informational purposes only. It
            is not in any way intended to be used as a substitute for professional medical advice, diagnosis, treatment
            or care.
          </blockquote>
          <p className="credits-cite">
            引用: UniProt Consortium. &quot;UniProt: the Universal Protein Knowledgebase in 2025&quot;. Nucleic Acids
            Res. 53:D609–D617 (2025).
          </p>

          <h3>Gene Ontology</h3>
          <ul>
            <li>
              作った人: Gene Ontology Consortium。UniProt {UNIPROT_RELEASE} の項目に載っている GO
              の注釈を、役割タグの穴埋めに使っています(キーワードでタグが付かない遺伝子だけ。詳細パネルで「GO
              から」の札が付いたタグ)。GO とタグの対応は、UniProt のキーワードの項目にある GO と、このサイトが選んだ GO
              です。
            </li>
            <li>
              ライセンス:{" "}
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
                CC BY 4.0
              </a>
              。UniProt {UNIPROT_RELEASE} に含まれる GO の注釈を使っています。GO のリリース日と DOI は、UniProt
              が公表していないため、記載できません。
            </li>
            <li>
              元へのリンク:{" "}
              <a href="https://geneontology.org/" target="_blank" rel="noreferrer">
                geneontology.org
              </a>
              、
              <a href="https://geneontology.org/docs/go-citation-policy/" target="_blank" rel="noreferrer">
                GO citation policy and license
              </a>
            </li>
          </ul>
          <p className="credits-cite">
            引用: Ashburner et al. &quot;Gene ontology: tool for the unification of biology&quot;. Nat Genet 25:25-9
            (2000). / The Gene Ontology Consortium. &quot;The Gene Ontology knowledgebase in 2026&quot;. Nucleic Acids
            Res., gkaf1292.
          </p>

          <h3>NCBI RefSeq</h3>
          <ul>
            <li>遺伝子の位置・名前・別名・産物名は、NCBI RefSeq の注釈から取りました(E-utilities)。</li>
            <li>
              NCBI
              は分子のデータの利用・再配布に制限を付けていません。ただし、登録者が特許・著作権などの権利を主張する場合があります。
            </li>
            <li>
              元へのリンク:{" "}
              <a href="https://www.ncbi.nlm.nih.gov/home/about/policies/" target="_blank" rel="noreferrer">
                NCBI Website and Data Usage Policies and Disclaimers
              </a>
            </li>
          </ul>

          <h3>BacDive</h3>
          <ul>
            <li>
              作った人: DSMZ(Leibniz Institute DSMZ)。株の体の形の型(桿菌・球菌など)を決めるときに、BacDive
              の細胞の形の語(rod-shaped・coccus-shaped など)で照合しました。弧菌・らせん菌の型は、BacDive
              の語だけでは決めず、分類学・文献を根拠にしています。
            </li>
            <li>
              ライセンス:{" "}
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
                CC BY 4.0
              </a>
            </li>
            <li>
              元へのリンク:{" "}
              <a href="https://bacdive.dsmz.de/about" target="_blank" rel="noreferrer">
                bacdive.dsmz.de/about
              </a>
            </li>
          </ul>
          <p className="credits-cite">
            引用: Schober et al. &quot;BacDive in 2025: the core database for prokaryotic strain data&quot;. Nucleic
            Acids Res. (2025). doi:10.1093/nar/gkae959
          </p>

          <h3 data-testid="credits-privacy">プライバシー</h3>
          <ul>
            <li>
              お気に入りとメモは、このブラウザ(localStorage)だけに保存します。サイトの外へは送りません。ブラウザのデータを消すと失われます。
            </li>
            <li>Cookie と、アクセス解析は使っていません。</li>
            <li data-testid="credits-privacy-submit">
              遺伝子を追加・補足するときは、送った内容がすぐに公開されます。人による送信かを確かめるため、そのときだけ
              Cloudflare Turnstile を読み込みます。送信の回数の上限のために、接続元(IP
              アドレス)を元に戻せない形にして、2日間だけ保存します。
            </li>
            <li>
              配信の Cloudflare と、データの保存先の Supabase は、通信の記録(IP アドレスなど)を持つことがあります。
            </li>
          </ul>

          <form method="dialog">
            <button type="submit" className="credits-close" data-testid="credits-close">
              閉じる
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
