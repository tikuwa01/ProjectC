// お気に入りと個人メモ(F-11・F-12。SPEC.md 4章、docs/DESIGN.md 4.8)。画面を使わない純粋な関数。
// 保存先はブラウザだけ(store.ts)。このファイルは通信の部品を読み込まない。

/** メモの上限(文字。コードポイントで数える) */
export const MEMO_LIMIT = 2000;
/** 読み込むファイルの大きさの上限(バイト) */
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const EXPORT_FORMAT = "projectc-personal";
export const EXPORT_VERSION = 1;

export interface Favorite {
  strainId: string;
  locusTag: string;
  /** 書き出したファイルを人が読むための遺伝子名(探す・描くには使わない) */
  symbol: string;
  /** ISO 8601 */
  addedAt: string;
  updatedAt: string;
  memo: string;
}

/** キー: 株の id + "|" + 遺伝子の番号 */
export const favoriteKey = (strainId: string, locusTag: string) => `${strainId}|${locusTag}`;

/** 保存しているもの(キー → お気に入り) */
export interface PersonalData {
  items: ReadonlyMap<string, Favorite>;
  /** 最後に書き出した時刻(ISO。なければ null) */
  lastExportAt: string | null;
  /** 最後に書き出したあとに変えたか */
  dirty: boolean;
}

export const EMPTY: PersonalData = { items: new Map(), lastExportAt: null, dirty: false };

/** メモを上限で切る(コードポイントで数える。改行はそのまま) */
export function clampMemo(text: string): string {
  const cps = [...text];
  return cps.length > MEMO_LIMIT ? cps.slice(0, MEMO_LIMIT).join("") : text;
}

export const memoLength = (text: string) => [...text].length;

const isStr = (v: unknown): v is string => typeof v === "string";
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** 1行を確かめる。形が違えば null */
export function parseFavorite(v: unknown): Favorite | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const { strainId, locusTag, symbol, addedAt, updatedAt, memo } = o;
  if (!isStr(strainId) || !isStr(locusTag) || strainId === "" || locusTag === "") return null;
  if (strainId.length > 100 || locusTag.length > 100 || strainId.includes("|")) return null;
  if (!isStr(addedAt) || !ISO.test(addedAt) || !isStr(updatedAt) || !ISO.test(updatedAt)) return null;
  if (memo !== undefined && !isStr(memo)) return null;
  if (symbol !== undefined && !isStr(symbol)) return null;
  return {
    strainId,
    locusTag,
    symbol: ((symbol as string | undefined) ?? "").slice(0, 100),
    addedAt,
    updatedAt,
    memo: clampMemo((memo as string | undefined) ?? ""),
  };
}

/** 保存の形(localStorage の値) */
interface Stored {
  version: 1;
  lastExportAt: string | null;
  dirty: boolean;
  items: Favorite[];
}

export function serialize(data: PersonalData): string {
  const stored: Stored = {
    version: 1,
    lastExportAt: data.lastExportAt,
    dirty: data.dirty,
    items: [...data.items.values()],
  };
  return JSON.stringify(stored);
}

/** 保存した値 → データ。読めなければ null(壊れた値は呼ぶ側が上書きしない) */
export function deserialize(raw: string | null): PersonalData | null {
  if (raw === null) return EMPTY;
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof doc !== "object" || doc === null) return null;
  const d = doc as Partial<Stored>;
  if (d.version !== 1 || !Array.isArray(d.items)) return null;
  const items = new Map<string, Favorite>();
  for (const v of d.items) {
    const f = parseFavorite(v);
    if (f) items.set(favoriteKey(f.strainId, f.locusTag), f);
  }
  return {
    items,
    lastExportAt: isStr(d.lastExportAt) ? d.lastExportAt : null,
    dirty: d.dirty === true,
  };
}

/** お気に入りにする(すでにあれば何もしない) */
export function addFavorite(
  data: PersonalData,
  g: { strainId: string; locusTag: string; symbol: string },
  now: string,
): PersonalData {
  const key = favoriteKey(g.strainId, g.locusTag);
  if (data.items.has(key)) return data;
  const items = new Map(data.items);
  items.set(key, { ...g, addedAt: now, updatedAt: now, memo: "" });
  return { ...data, items, dirty: true };
}

export function removeFavorite(data: PersonalData, key: string): PersonalData {
  if (!data.items.has(key)) return data;
  const items = new Map(data.items);
  items.delete(key);
  return { ...data, items, dirty: true };
}

/** メモを書く(お気に入りでなければ何もしない。上限で切る) */
export function setMemo(data: PersonalData, key: string, memo: string, now: string): PersonalData {
  const f = data.items.get(key);
  const text = clampMemo(memo);
  if (!f || f.memo === text) return data;
  const items = new Map(data.items);
  items.set(key, { ...f, memo: text, updatedAt: now });
  return { ...data, items, dirty: true };
}

/** 書き出すファイルの中身 */
export function exportDocument(data: PersonalData, now: string): string {
  const items = [...data.items.values()].sort(
    (a, b) => a.strainId.localeCompare(b.strainId) || a.locusTag.localeCompare(b.locusTag),
  );
  return JSON.stringify({ format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: now, items }, null, 2) + "\n";
}

/** 書き出したあと: 最後に書き出した時刻を覚え、変更の印を消す */
export const markExported = (data: PersonalData, now: string): PersonalData => ({
  ...data,
  lastExportAt: now,
  dirty: false,
});

/** 書き出すファイルの名前(手元の日付) */
export function exportFileName(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `projectc-favorites-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
}

export interface ImportResult {
  data: PersonalData;
  added: number;
  updated: number;
  same: number;
  /** 形が違って読めなかった行 */
  skipped: number;
}

export type ImportError = "too-large" | "not-json" | "wrong-format" | "newer-version";

/**
 * 読み込み: 今あるものに足す。同じキーは updatedAt の新しい方を残す(同じ時刻なら今あるもの)。
 * 知らない株の行も残す(画面には出ない)
 */
export function importDocument(
  data: PersonalData,
  text: string,
  bytes = new TextEncoder().encode(text).length,
): ImportResult | { error: ImportError } {
  if (bytes > IMPORT_MAX_BYTES) return { error: "too-large" };
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return { error: "not-json" };
  }
  if (typeof doc !== "object" || doc === null) return { error: "wrong-format" };
  const d = doc as { format?: unknown; version?: unknown; items?: unknown };
  if (d.format !== EXPORT_FORMAT || typeof d.version !== "number" || !Array.isArray(d.items))
    return { error: "wrong-format" };
  if (d.version > EXPORT_VERSION) return { error: "newer-version" };
  const items = new Map(data.items);
  let added = 0;
  let updated = 0;
  let same = 0;
  let skipped = 0;
  for (const v of d.items) {
    const f = parseFavorite(v);
    if (!f) {
      skipped++;
      continue;
    }
    const key = favoriteKey(f.strainId, f.locusTag);
    const old = items.get(key);
    if (!old) {
      items.set(key, f);
      added++;
    } else if (f.updatedAt > old.updatedAt) {
      items.set(key, f);
      updated++;
    } else same++;
  }
  const changed = added + updated > 0;
  return { data: changed ? { ...data, items, dirty: true } : data, added, updated, same, skipped };
}

/** 株ごとの件数 */
export function countByStrain(data: PersonalData): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of data.items.values()) out.set(f.strainId, (out.get(f.strainId) ?? 0) + 1);
  return out;
}
