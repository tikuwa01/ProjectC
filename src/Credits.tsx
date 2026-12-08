// 出典とライセンス(docs/DATA_SOURCES.md 3章、SPEC.md 7章)。画面の右下のリンクから開く。
// 文言は DATA_SOURCES.md のとおり。UniProt の免責は原文(英語)をそのまま載せる(rest.uniprot.org/help/license、2024-12-18)。

import { useRef } from "react";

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
