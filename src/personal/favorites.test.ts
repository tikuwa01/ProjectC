import { describe, expect, it } from "vitest";
import {
  addFavorite,
  clampMemo,
  countByStrain,
  deserialize,
  EMPTY,
  exportDocument,
  exportFileName,
  favoriteKey,
  importDocument,
  IMPORT_MAX_BYTES,
  markExported,
  MEMO_LIMIT,
  memoLength,
  removeFavorite,
  serialize,
  setMemo,
} from "./favorites";
import { BROKEN_KEY, createPersonalStore, type KeyValue, STORAGE_KEY } from "./store";

const T1 = "2026-12-09T01:00:00.000Z";
const T2 = "2026-12-09T02:00:00.000Z";
const T3 = "2026-12-09T03:00:00.000Z";
const lacZ = { strainId: "ecoli-k12-mg1655", locusTag: "b0344", symbol: "lacZ" };
const kaiA = { strainId: "synechococcus-pcc7942", locusTag: "Synpcc7942_1218", symbol: "kaiA" };
const K = favoriteKey(lacZ.strainId, lacZ.locusTag);

describe("お気に入りの足し引きとメモ", () => {
  it("足す・同じものは足さない・外す", () => {
    const a = addFavorite(EMPTY, lacZ, T1);
    expect([...a.items.keys()]).toEqual([K]);
    expect(a.dirty).toBe(true);
    expect(addFavorite(a, lacZ, T2)).toBe(a);
    expect(removeFavorite(a, K).items.size).toBe(0);
    expect(removeFavorite(EMPTY, K)).toBe(EMPTY);
  });

  it("メモは 2,000 文字(コードポイント)で切る。絵文字・改行もそのまま数える", () => {
    const long = "あ".repeat(MEMO_LIMIT + 5);
    expect(memoLength(clampMemo(long))).toBe(MEMO_LIMIT);
    const emoji = "🧬".repeat(MEMO_LIMIT);
    expect(clampMemo(emoji)).toBe(emoji);
    expect(memoLength(emoji)).toBe(MEMO_LIMIT);
    const a = setMemo(addFavorite(EMPTY, lacZ, T1), K, long, T2);
    expect(memoLength(a.items.get(K)!.memo)).toBe(MEMO_LIMIT);
    expect(a.items.get(K)!.updatedAt).toBe(T2);
  });

  it("お気に入りでない遺伝子にはメモを書かない", () => {
    expect(setMemo(EMPTY, K, "x", T1)).toBe(EMPTY);
  });

  it("株ごとの件数", () => {
    const a = addFavorite(addFavorite(EMPTY, lacZ, T1), kaiA, T1);
    expect(countByStrain(a)).toEqual(
      new Map([
        ["ecoli-k12-mg1655", 1],
        ["synechococcus-pcc7942", 1],
      ]),
    );
  });
});

describe("保存の形", () => {
  it("往復で同じ", () => {
    const a = setMemo(addFavorite(EMPTY, lacZ, T1), K, "β-ガラクトシダーゼ\n2行目", T2);
    const b = deserialize(serialize(a))!;
    expect([...b.items.values()]).toEqual([...a.items.values()]);
    expect(b.dirty).toBe(true);
  });

  it("何もなければ空、壊れていれば null", () => {
    expect(deserialize(null)).toBe(EMPTY);
    expect(deserialize("{")).toBeNull();
    expect(deserialize('{"version":2,"items":[]}')).toBeNull();
  });

  it("形の違う行だけを捨てる", () => {
    const d = deserialize(
      JSON.stringify({
        version: 1,
        items: [
          { ...lacZ, addedAt: T1, updatedAt: T1, memo: "" },
          { strainId: "x", locusTag: "", addedAt: T1, updatedAt: T1 },
          { strainId: "a|b", locusTag: "c", addedAt: T1, updatedAt: T1 },
          { ...kaiA, addedAt: "昨日", updatedAt: T1 },
          "文字",
        ],
      }),
    )!;
    expect([...d.items.keys()]).toEqual([K]);
  });
});

describe("書き出しと読み込み", () => {
  const base = setMemo(addFavorite(addFavorite(EMPTY, lacZ, T1), kaiA, T1), K, "メモ", T2);

  it("書き出したものを空に読み込むと元どおり", () => {
    const text = exportDocument(base, T3);
    const r = importDocument(EMPTY, text);
    if ("error" in r) throw new Error(r.error);
    expect(r).toMatchObject({ added: 2, updated: 0, same: 0, skipped: 0 });
    expect(new Map(r.data.items)).toEqual(new Map(base.items));
    expect(JSON.parse(text)).toMatchObject({ format: "projectc-personal", version: 1, exportedAt: T3 });
  });

  it("足し方: 同じキーは updatedAt の新しい方。同じ時刻なら今あるもの", () => {
    const newer = setMemo(base, K, "新しいメモ", T3);
    const r = importDocument(base, exportDocument(newer, T3));
    if ("error" in r) throw new Error(r.error);
    expect(r).toMatchObject({ added: 0, updated: 1, same: 1 });
    expect(r.data.items.get(K)!.memo).toBe("新しいメモ");
    const older = importDocument(newer, exportDocument(base, T3));
    if ("error" in older) throw new Error(older.error);
    expect(older.data.items.get(K)!.memo).toBe("新しいメモ");
    expect(older.data).toBe(newer);
  });

  it("知らない株の行も残す", () => {
    const doc = {
      format: "projectc-personal",
      version: 1,
      items: [{ strainId: "mystery", locusTag: "m1", addedAt: T1, updatedAt: T1 }],
    };
    const r = importDocument(EMPTY, JSON.stringify(doc));
    if ("error" in r) throw new Error(r.error);
    expect(r.data.items.has("mystery|m1")).toBe(true);
  });

  it("読めないファイル", () => {
    expect(importDocument(EMPTY, "abc")).toEqual({ error: "not-json" });
    expect(importDocument(EMPTY, "[]")).toEqual({ error: "wrong-format" });
    expect(importDocument(EMPTY, JSON.stringify({ format: "other", version: 1, items: [] }))).toEqual({
      error: "wrong-format",
    });
    expect(importDocument(EMPTY, JSON.stringify({ format: "projectc-personal", version: 9, items: [] }))).toEqual({
      error: "newer-version",
    });
    expect(importDocument(EMPTY, "{}", IMPORT_MAX_BYTES + 1)).toEqual({ error: "too-large" });
  });

  it("書き出したら変更の印を消す。ファイル名は日付", () => {
    expect(markExported(base, T3)).toMatchObject({ dirty: false, lastExportAt: T3 });
    expect(exportFileName(new Date(2026, 11, 9))).toBe("projectc-favorites-20261209.json");
  });
});

/** 覚えるだけの storage */
function memoryKv(init: Record<string, string> = {}, quota = Infinity): KeyValue & { map: Map<string, string> } {
  const map = new Map(Object.entries(init));
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      if (v.length > quota) throw new DOMException("full", "QuotaExceededError");
      map.set(k, v);
    },
  };
}

describe("ブラウザへの保存(store)", () => {
  it("保存して、作り直しても読める。変わったら知らせる", () => {
    const kv = memoryKv();
    const s = createPersonalStore(kv);
    let n = 0;
    s.subscribe(() => n++);
    expect(s.update((d) => addFavorite(d, lacZ, T1))).toBe(true);
    expect(n).toBe(1);
    expect(createPersonalStore(kv).get().items.has(K)).toBe(true);
  });

  it("壊れた値は別の場所に写して残し、空から始める", () => {
    const kv = memoryKv({ [STORAGE_KEY]: "{壊れ" });
    const s = createPersonalStore(kv);
    expect(s.problem()).toBe("broken");
    expect(s.get().items.size).toBe(0);
    expect(kv.map.get(BROKEN_KEY)).toBe("{壊れ");
    expect(kv.map.get(STORAGE_KEY)).toBe("{壊れ");
  });

  it("容量を超えたら保存せず、画面の値も変えない", () => {
    const kv = memoryKv({}, 400);
    const s = createPersonalStore(kv);
    expect(s.update((d) => addFavorite(d, lacZ, T1))).toBe(true);
    expect(s.update((d) => setMemo(d, K, "x".repeat(500), T2))).toBe(false);
    expect(s.problem()).toBe("quota");
    expect(s.get().items.get(K)!.memo).toBe("");
  });

  it("storage が使えないとき", () => {
    const s = createPersonalStore(null);
    expect(s.problem()).toBe("unavailable");
    expect(s.update((d) => addFavorite(d, lacZ, T1))).toBe(false);
  });

  it("別のタブの変更を読み直す", () => {
    const kv = memoryKv();
    const a = createPersonalStore(kv);
    const b = createPersonalStore(kv);
    a.update((d) => addFavorite(d, lacZ, T1));
    expect(b.get().items.size).toBe(0);
    b.reload();
    expect(b.get().items.has(K)).toBe(true);
  });
});

describe("外へ送らない(SPEC.md 6章)", () => {
  it("src/personal は通信の部品を読み込まない", () => {
    const sources = import.meta.glob<string>(["./*.ts", "./*.tsx", "!./*.test.ts"], {
      query: "?raw",
      import: "default",
      eager: true,
    });
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(2);
    for (const [f, src] of Object.entries(sources))
      expect(src, f).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|supabase|EventSource|import\(/i);
  });
});
