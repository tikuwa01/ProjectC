// 遺伝子を追加・補足する窓(タスク6-1。SPEC.md 6章 Q-07〜Q-09・Q-49・Q-53〜Q-55、docs/DESIGN.md 5.3)。
// まず名前・番号で探し(F-08 を使い回す)、見つかれば補足、見つからないときだけ新しい遺伝子として登録する。
// 送り先は同じサイトの /api/submit(Cloudflare Worker)。Turnstile を通す。開いている間だけ描く(閉じると消える)。

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  type FieldError,
  type GeneDraft,
  LIMITS,
  nameKey,
  type NoteDraft,
  resultMessage,
  type SubmissionContext,
  type SubmitResult,
  type SubmitStatus,
  tidy,
  validateGene,
  validateNote,
} from "../model/submission";
import type { Gene, Strain } from "../model/types";
import type { SearchResult } from "../search/search";
import type { CandidateText } from "./SearchBox";
import { loadTurnstile } from "./turnstile";

export type SubmitTarget = { mode: "find"; query: string } | { mode: "note"; gene: Gene; strainId: string };

type Step =
  | { kind: "find" }
  | { kind: "note"; gene: Gene; strainId: string }
  | { kind: "gene" }
  | { kind: "done"; result: Extract<SubmitResult, { ok: true }>; what: "gene" | "note"; gene: Gene | null };

interface Props {
  target: SubmitTarget;
  onClose: () => void;
  strains: Strain[];
  /** 新しい遺伝子の株の初めの値(今見ている株) */
  defaultStrainId: string | null;
  search: (q: string) => SearchResult;
  describe: (g: Gene) => CandidateText;
  /** 周辺の遺伝子を読み終えるたびに増える */
  version: number;
  loading: boolean;
  strainOf: (g: Gene) => Strain | undefined;
  /** 株の既にある遺伝子(名前・別名・番号 → 遺伝子)。送る前の重なりの確かめ */
  knownNames: (strainId: string) => ReadonlyMap<string, Gene>;
  /** 選べるタグの名前(未分類を除く) */
  tags: readonly string[];
  /** 地図でその遺伝子を見る(窓を閉じる) */
  onShowGene: (g: Gene) => void;
  /** 送れたとき(試し送信を除く)。新しい遺伝子なら訪問者の一覧を、補足なら補足を読み直す */
  onSubmitted: (what: "gene" | "note", id: string) => void;
  /** 送れた新しい遺伝子(読み直したあと。まだなら null) */
  findGene: (id: string) => Gene | null;
}

const EMPTY_GENE = (strainId: string, repliconId: string, symbol: string): GeneDraft => ({
  strainId,
  repliconId,
  symbol,
  proteinName: "",
  alias: "",
  roleTags: [],
  description: "",
  uniprotId: "",
  start: null,
  end: null,
  strand: "",
  sourceNote: "",
});

/** 受付の様子を読む。読めない(開発サーバー・届かない)ときは準備中 */
async function fetchStatus(): Promise<SubmitStatus> {
  try {
    const res = await fetch("/api/status", { headers: { Accept: "application/json" } });
    const b = (await res.json()) as Partial<SubmitStatus>;
    return {
      ready: res.ok && b.ready === true && typeof b.siteKey === "string",
      preview: b.preview === true,
      siteFull: b.siteFull === true,
      siteKey: typeof b.siteKey === "string" ? b.siteKey : null,
    };
  } catch {
    return { ready: false, preview: false, siteFull: false, siteKey: null };
  }
}

async function postSubmission(body: unknown): Promise<SubmitResult> {
  try {
    const res = await fetch("/api/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const r = (await res.json()) as SubmitResult;
    return typeof r === "object" && r !== null && "ok" in r ? r : { ok: false, code: "error" };
  } catch {
    return { ok: false, code: "error" };
  }
}

/** Turnstile の枠。token が取れたら onToken、切れたら null */
function Turnstile({
  siteKey,
  onToken,
  resetKey,
}: {
  siteKey: string;
  onToken: (t: string | null) => void;
  resetKey: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const cb = useRef(onToken);
  useEffect(() => {
    cb.current = onToken;
  });
  useEffect(() => {
    let id: string | null = null;
    let alive = true;
    loadTurnstile().then(
      (api) => {
        if (!alive || !ref.current) return;
        id = api.render(ref.current, {
          sitekey: siteKey,
          language: "ja",
          size: "flexible",
          callback: (t) => cb.current(t),
          "expired-callback": () => cb.current(null),
          "error-callback": () => cb.current(null),
        });
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
      cb.current(null);
      if (id !== null) window.turnstile?.remove(id);
    };
  }, [siteKey, resetKey]);
  return (
    <div className="submit-turnstile" data-testid="submit-turnstile">
      <div ref={ref} />
      {failed && (
        <p className="submit-error">確かめの部品を読み込めませんでした。通信を確かめて、開き直してください。</p>
      )}
    </div>
  );
}

function Field({
  id,
  label,
  required,
  errors,
  hint,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  errors: FieldError[];
  hint?: string;
  children: React.ReactNode;
}) {
  const mine = errors.filter((e) => e.field === id);
  return (
    <div className="submit-field" data-field={id}>
      <label htmlFor={`submit-${id}`}>
        {label}
        {required && <span className="submit-required">必須</span>}
      </label>
      {children}
      {hint && <p className="submit-hint">{hint}</p>}
      {mine.map((e) => (
        <p key={e.message} className="submit-error" data-testid={`submit-error-${id}`}>
          {e.message}
        </p>
      ))}
    </div>
  );
}

const count = (s: string, max: number) => `${[...tidy(s)].length} / ${max} 字`;

export function SubmitDialog(props: Props) {
  const { target, onClose, strains, search, describe, version, loading, strainOf, knownNames, tags } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [status, setStatus] = useState<SubmitStatus | null>(null);
  const [step, setStep] = useState<Step>(() =>
    target.mode === "note" ? { kind: "note", gene: target.gene, strainId: target.strainId } : { kind: "find" },
  );
  const [query, setQuery] = useState(target.mode === "find" ? target.query : "");
  const available = strains.filter((s) => s.available);
  const firstStrain = available.find((s) => s.id === props.defaultStrainId) ?? available[0];
  const firstReplicon = (s: Strain | undefined) => s?.replicons.find((r) => r.present)?.id ?? "";
  const [gene, setGene] = useState<GeneDraft>(() =>
    EMPTY_GENE(firstStrain?.id ?? "", firstReplicon(firstStrain), /^\S{1,20}$/.test(query.trim()) ? query.trim() : ""),
  );
  const [note, setNote] = useState({ note: "", sourceNote: "" });
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [dup, setDup] = useState<Gene | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    let alive = true;
    void fetchStatus().then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, []);

  const ctx: SubmissionContext = useMemo(
    () => ({
      replicons: (id) =>
        strains
          .find((s) => s.id === id && s.available)
          ?.replicons.filter((r) => r.present && r.length !== null)
          .map((r) => ({ id: r.id, length: r.length! })) ?? [],
      tagNames: new Set(tags),
    }),
    [strains, tags],
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const result = useMemo(() => (query.trim() === "" ? null : search(query)), [query, search, version]);

  const canSend = !!status?.ready && !status.siteFull && !!token && !sending;
  const strain = available.find((s) => s.id === gene.strainId);

  // 重なった遺伝子に補足を書く窓へ移る(Q-54。番号のある遺伝子にも訪問者の遺伝子にも)
  const writeNoteTo = (g: Gene) => {
    const st = strainOf(g);
    if (!st) return;
    setErrors([]);
    setMessage(null);
    setDup(null);
    setStep({ kind: "note", gene: g, strainId: st.id });
  };
  const onWriteNote = dup && canWriteNote(dup) && strainOf(dup) ? writeNoteTo : null;

  const send = async () => {
    setMessage(null);
    setDup(null);
    if (step.kind === "gene") {
      const errs = validateGene(gene, ctx);
      setErrors(errs);
      if (errs.length > 0) return setMessage("入力に直すところがあります");
      const known = knownNames(gene.strainId);
      for (const s of [gene.symbol, gene.alias]) {
        const hit = nameKey(s) !== "" ? known.get(nameKey(s)) : undefined;
        if (hit) {
          setDup(hit);
          return setMessage(`同じ名前の遺伝子(${hit.symbol})が既にあります。補足として送ってください`);
        }
      }
    } else if (step.kind === "note") {
      const draft: NoteDraft = { strainId: step.strainId, ...noteTargetOf(step.gene), ...note };
      const errs = validateNote(draft, ctx);
      setErrors(errs);
      if (errs.length > 0) return setMessage("入力に直すところがあります");
    } else return;
    if (!token) return;
    setSending(true);
    const body =
      step.kind === "gene"
        ? { kind: "gene", gene, turnstileToken: token }
        : {
            kind: "note",
            note: { strainId: step.strainId, ...noteTargetOf(step.gene), ...note },
            turnstileToken: token,
          };
    const r = await postSubmission(body);
    setSending(false);
    // Turnstile の token は1回しか使えない
    setToken(null);
    setResetKey((k) => k + 1);
    if (r.ok) {
      if (!r.dryRun) props.onSubmitted(step.kind, r.id);
      setStep({ kind: "done", result: r, what: step.kind, gene: step.kind === "note" ? step.gene : null });
      return;
    }
    if (r.errors) setErrors(r.errors);
    if (r.code === "limit_site") setStatus((s) => (s ? { ...s, siteFull: true } : s));
    if (r.code === "duplicate" && r.duplicate?.id) setDup(props.findGene(r.duplicate.id));
    setMessage(resultMessage(r));
  };

  const close = () => ref.current?.close();
  const done = step.kind === "done" ? step : null;
  const newGene = done && done.what === "gene" && !done.result.dryRun ? props.findGene(done.result.id) : null;

  return (
    <dialog
      ref={ref}
      className="credits submit-dialog"
      data-testid="submit-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="credits-body">
        <h2 id={titleId}>
          {step.kind === "note" ? "補足を書く" : step.kind === "gene" ? "新しい遺伝子を追加" : "遺伝子を追加・補足する"}
        </h2>
        {status && !status.ready && (
          <p className="submit-banner" data-testid="submit-not-ready" role="status">
            準備中です。まだ送れません。
          </p>
        )}
        {status?.ready && status.siteFull && (
          <p className="submit-banner" data-testid="submit-site-full" role="status">
            今日の受付は終わりました(サイト全体の上限)。明日またお試しください。
          </p>
        )}
        {status?.ready && status.preview && (
          <p className="submit-banner submit-banner-preview" data-testid="submit-preview" role="status">
            プレビューなので、送っても保存しません(試し送信)。
          </p>
        )}

        {step.kind === "find" && (
          <>
            <p>
              まず、追加したい遺伝子がもうないか、名前・番号で探してください。あれば補足を、なければ新しい遺伝子として登録できます。
            </p>
            <input
              className="search-input submit-find-input"
              data-testid="submit-find-input"
              type="search"
              aria-label="遺伝子名・タンパク質名・番号"
              placeholder="遺伝子名・タンパク質名・番号"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            {loading && <p className="submit-hint">周辺の遺伝子を読み込み中…</p>}
            {result && (
              <ul className="submit-hits" data-testid="submit-hits">
                {result.hits.slice(0, 20).map((h) => {
                  const d = describe(h.gene);
                  const s = strainOf(h.gene);
                  const canNote = canWriteNote(h.gene) && !!s;
                  return (
                    <li key={h.gene.id} className="submit-hit" data-gene={h.gene.id}>
                      <span className="search-symbol">{h.gene.symbol}</span>
                      <span className="search-place">
                        {d.place}
                        {h.gene.origin === "visitor" && "・訪問者の追加"}
                      </span>
                      {canNote ? (
                        <button
                          type="button"
                          data-testid="submit-choose"
                          onClick={() => {
                            setErrors([]);
                            setMessage(null);
                            setStep({ kind: "note", gene: h.gene, strainId: s!.id });
                          }}
                        >
                          補足を書く
                        </button>
                      ) : (
                        <button type="button" data-testid="submit-show" onClick={() => props.onShowGene(h.gene)}>
                          見る
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {result && result.total === 0 && <p data-testid="submit-no-hits">見つかりませんでした。</p>}
            <p className="submit-hint">訪問者の追加した遺伝子にも、補足を書けます。</p>
            <div className="submit-actions">
              <button
                type="button"
                className="submit-secondary"
                data-testid="submit-new"
                onClick={() => {
                  setErrors([]);
                  setMessage(null);
                  setStep({ kind: "gene" });
                }}
              >
                見つからない: 新しい遺伝子として登録する
              </button>
            </div>
          </>
        )}

        {step.kind === "note" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            noValidate
          >
            <p data-testid="submit-note-target">
              宛先: <strong>{step.gene.symbol}</strong>(
              {step.gene.origin === "visitor" ? "訪問者の追加" : step.gene.locusTag}、{describe(step.gene).place})
            </p>
            <Field
              id="note"
              label="補足"
              required
              errors={errors}
              hint={`${count(note.note, LIMITS.note)}。リンクは出典の欄に書いてください`}
            >
              <textarea
                id="submit-note"
                data-testid="submit-note"
                rows={5}
                maxLength={LIMITS.note + 50}
                value={note.note}
                onChange={(e) => setNote({ ...note, note: e.target.value })}
              />
            </Field>
            <Field
              id="sourceNote"
              label="出典(論文・データベースなど。リンク可)"
              errors={errors}
              hint={count(note.sourceNote, LIMITS.sourceNote)}
            >
              <textarea
                id="submit-sourceNote"
                data-testid="submit-source"
                rows={2}
                maxLength={LIMITS.sourceNote + 50}
                value={note.sourceNote}
                onChange={(e) => setNote({ ...note, sourceNote: e.target.value })}
              />
            </Field>
            <SendArea
              {...{
                status,
                setToken,
                resetKey,
                canSend,
                sending,
                message,
                dup,
                onShowGene: props.onShowGene,
                onWriteNote,
              }}
            />
          </form>
        )}

        {step.kind === "gene" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            noValidate
          >
            <Field id="strainId" label="株" required errors={errors}>
              <select
                id="submit-strainId"
                data-testid="submit-strain"
                value={gene.strainId}
                onChange={(e) => {
                  const s = available.find((x) => x.id === e.target.value);
                  setGene({ ...gene, strainId: e.target.value, repliconId: firstReplicon(s) });
                }}
              >
                {available.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="repliconId" label="DNA 分子" required errors={errors}>
              <select
                id="submit-repliconId"
                data-testid="submit-replicon"
                value={gene.repliconId}
                onChange={(e) => setGene({ ...gene, repliconId: e.target.value })}
              >
                {strain?.replicons
                  .filter((r) => r.present)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}({r.length?.toLocaleString("en-US")} bp)
                    </option>
                  ))}
              </select>
            </Field>
            <Field
              id="symbol"
              label="遺伝子名"
              required
              errors={errors}
              hint={`${LIMITS.symbol}字まで。空白なし(例 abcD)`}
            >
              <input
                id="submit-symbol"
                data-testid="submit-symbol"
                value={gene.symbol}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(e) => setGene({ ...gene, symbol: e.target.value })}
              />
            </Field>
            <div className="submit-position">
              <Field id="start" label="始まり" required errors={errors}>
                <input
                  id="submit-start"
                  data-testid="submit-start"
                  inputMode="numeric"
                  value={gene.start ?? ""}
                  onChange={(e) => setGene({ ...gene, start: toInt(e.target.value) })}
                />
              </Field>
              <Field id="end" label="終わり" required errors={errors}>
                <input
                  id="submit-end"
                  data-testid="submit-end"
                  inputMode="numeric"
                  value={gene.end ?? ""}
                  onChange={(e) => setGene({ ...gene, end: toInt(e.target.value) })}
                />
              </Field>
              <Field id="strand" label="向き" required errors={errors}>
                <select
                  id="submit-strand"
                  data-testid="submit-strand"
                  value={gene.strand}
                  onChange={(e) => setGene({ ...gene, strand: e.target.value as GeneDraft["strand"] })}
                >
                  <option value="">選ぶ</option>
                  <option value="+">+鎖</option>
                  <option value="-">−鎖</option>
                </select>
              </Field>
            </div>
            <p className="submit-hint">
              位置は塩基の番号(1 から)。原点をまたぐ遺伝子は、始まりを終わりより大きく書きます。
            </p>
            <fieldset className="submit-field submit-tags" data-field="roleTags">
              <legend>
                役割タグ<span className="submit-required">必須・{LIMITS.tagsMax}個まで</span>
              </legend>
              <div className="submit-tag-list" data-testid="submit-tags">
                {tags.map((t) => {
                  const on = gene.roleTags.includes(t);
                  return (
                    <label key={t} className={`submit-tag${on ? " submit-tag-on" : ""}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={!on && gene.roleTags.length >= LIMITS.tagsMax}
                        onChange={() =>
                          setGene({
                            ...gene,
                            roleTags: on ? gene.roleTags.filter((x) => x !== t) : [...gene.roleTags, t],
                          })
                        }
                      />
                      {t}
                    </label>
                  );
                })}
              </div>
              <p className="submit-hint">合うタグがなければ、近いものを選び、説明に書いてください。</p>
              {errors
                .filter((e) => e.field === "roleTags")
                .map((e) => (
                  <p key={e.message} className="submit-error" data-testid="submit-error-roleTags">
                    {e.message}
                  </p>
                ))}
            </fieldset>
            <Field id="proteinName" label="タンパク質名" errors={errors} hint={`${LIMITS.proteinName}字まで`}>
              <input
                id="submit-proteinName"
                data-testid="submit-proteinName"
                value={gene.proteinName}
                onChange={(e) => setGene({ ...gene, proteinName: e.target.value })}
              />
            </Field>
            <Field id="alias" label="別名・通称" errors={errors} hint={`${LIMITS.alias}字まで`}>
              <input
                id="submit-alias"
                data-testid="submit-alias"
                value={gene.alias}
                onChange={(e) => setGene({ ...gene, alias: e.target.value })}
              />
            </Field>
            <Field
              id="description"
              label="説明"
              errors={errors}
              hint={`${count(gene.description, LIMITS.description)}。リンクは出典の欄に`}
            >
              <textarea
                id="submit-description"
                data-testid="submit-description"
                rows={4}
                maxLength={LIMITS.description + 50}
                value={gene.description}
                onChange={(e) => setGene({ ...gene, description: e.target.value })}
              />
            </Field>
            <Field
              id="uniprotId"
              label="UniProt の番号"
              errors={errors}
              hint="分かれば(例 P00722)。形だけ確かめ、「訪問者の入力(未確認)」と出します"
            >
              <input
                id="submit-uniprotId"
                data-testid="submit-uniprotId"
                value={gene.uniprotId}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(e) => setGene({ ...gene, uniprotId: e.target.value })}
              />
            </Field>
            <Field
              id="sourceNote"
              label="出典(論文・データベースなど。リンク可)"
              errors={errors}
              hint={count(gene.sourceNote, LIMITS.sourceNote)}
            >
              <textarea
                id="submit-sourceNote"
                data-testid="submit-source"
                rows={2}
                maxLength={LIMITS.sourceNote + 50}
                value={gene.sourceNote}
                onChange={(e) => setGene({ ...gene, sourceNote: e.target.value })}
              />
            </Field>
            <SendArea
              {...{
                status,
                setToken,
                resetKey,
                canSend,
                sending,
                message,
                dup,
                onShowGene: props.onShowGene,
                onWriteNote,
              }}
            />
          </form>
        )}

        {done && (
          <div data-testid="submit-done" role="status">
            <p>{resultMessage(done.result)}</p>
            {!done.result.dryRun && (
              <p className="submit-hint">
                {done.what === "gene"
                  ? "地図に「訪問者の追加・未確認」として出ます。"
                  : "詳細パネルに「訪問者の補足・未確認」として出ます。"}
                誤りや荒らしは、管理者が隠すことがあります。
              </p>
            )}
            {newGene && (
              <button
                type="button"
                className="submit-primary"
                data-testid="submit-show-new"
                onClick={() => props.onShowGene(newGene)}
              >
                地図で見る
              </button>
            )}
          </div>
        )}

        <p className="submit-hint submit-privacy">
          送った内容はすぐに公開され、誰でも見られます。名前やメールアドレスは書かないでください。回数の上限のために、接続元(IP
          アドレス)を元に戻せない形にして2日間だけ残します。
        </p>
        <div className="submit-actions">
          {(step.kind === "note" || step.kind === "gene") && target.mode === "find" && (
            <button
              type="button"
              className="submit-secondary"
              data-testid="submit-back"
              onClick={() => setStep({ kind: "find" })}
            >
              ‹ 探すに戻る
            </button>
          )}
          <button type="button" className="credits-close" data-testid="submit-close" onClick={close}>
            閉じる
          </button>
        </div>
      </div>
    </dialog>
  );
}

const toInt = (s: string): number | null => {
  const t = s.normalize("NFKC").replace(/[,\s]/g, "");
  return /^\d{1,9}$/.test(t) ? Number(t) : null;
};

/** 補足を書ける遺伝子か(番号のある遺伝子と、訪問者の追加した遺伝子。Q-54) */
function canWriteNote(g: Gene): boolean {
  return g.origin === "visitor" ? g.id !== "" : !!g.locusTag;
}

/** 補足の宛先(どちらか1つ。使わない方は "") */
function noteTargetOf(g: Gene): { locusTag: string; visitorGeneId: string } {
  return g.origin === "visitor"
    ? { locusTag: "", visitorGeneId: g.id }
    : { locusTag: g.locusTag ?? "", visitorGeneId: "" };
}

function SendArea({
  status,
  setToken,
  resetKey,
  canSend,
  sending,
  message,
  dup,
  onShowGene,
  onWriteNote,
}: {
  status: SubmitStatus | null;
  setToken: (t: string | null) => void;
  resetKey: number;
  canSend: boolean;
  sending: boolean;
  message: string | null;
  dup: Gene | null;
  onShowGene: (g: Gene) => void;
  /** 重なった遺伝子に補足を書く窓へ移る。書けない遺伝子なら null */
  onWriteNote: ((g: Gene) => void) | null;
}) {
  return (
    <div className="submit-send">
      {status?.ready && !status.siteFull && status.siteKey && (
        <Turnstile siteKey={status.siteKey} onToken={setToken} resetKey={resetKey} />
      )}
      {message && (
        <p className="submit-error" data-testid="submit-message" role="alert">
          {message}
        </p>
      )}
      {dup && (
        <button
          type="button"
          className="submit-secondary"
          data-testid="submit-dup-show"
          onClick={() => onShowGene(dup)}
        >
          {dup.symbol} を見る
        </button>
      )}
      {dup && onWriteNote && (
        <button
          type="button"
          className="submit-secondary"
          data-testid="submit-dup-note"
          onClick={() => onWriteNote(dup)}
        >
          {dup.symbol} に補足を書く
        </button>
      )}
      <button type="submit" className="submit-primary" data-testid="submit-send" disabled={!canSend}>
        {sending ? "送っています…" : "送る"}
      </button>
    </div>
  );
}
