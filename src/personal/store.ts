// お気に入りと個人メモの保存(F-11・F-12。docs/DESIGN.md 4.8)。ブラウザの localStorage だけ。
// 通信の部品は読み込まない(store.test.ts でソースを確かめる)。

import { deserialize, EMPTY, type PersonalData, serialize } from "./favorites";

export const STORAGE_KEY = "projectc.personal.v1";
/** 読めなかった値を、上書きせずに残しておく場所 */
export const BROKEN_KEY = "projectc.personal.v1.broken";

export type StoreProblem = "unavailable" | "broken" | "quota" | null;

/** storage の差し替え(テスト用)。window.localStorage と同じ形 */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface PersonalStore {
  get(): PersonalData;
  /** 最後に起きた保存の問題(画面に知らせる) */
  problem(): StoreProblem;
  /** 変える。保存できなければ false(画面の値も変えない) */
  update(fn: (d: PersonalData) => PersonalData): boolean;
  subscribe(listener: () => void): () => void;
  /** 別のタブで変わったとき(storage イベント)に呼ぶ */
  reload(): void;
}

export function createPersonalStore(kv: KeyValue | null): PersonalStore {
  let data: PersonalData = EMPTY;
  let problem: StoreProblem = kv ? null : "unavailable";
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());

  const load = () => {
    if (!kv) return;
    let raw: string | null;
    try {
      raw = kv.getItem(STORAGE_KEY);
    } catch {
      problem = "unavailable";
      return;
    }
    const parsed = deserialize(raw);
    if (parsed) {
      data = parsed;
      return;
    }
    // 読めない値は消さずに別の場所へ写し、空から始める
    try {
      if (raw !== null && kv.getItem(BROKEN_KEY) === null) kv.setItem(BROKEN_KEY, raw);
    } catch {
      // 写せなくても、元の値は上書きしない(下の update で初めて書く)
    }
    data = EMPTY;
    problem = "broken";
  };
  load();

  return {
    get: () => data,
    problem: () => problem,
    update(fn) {
      const next = fn(data);
      if (next === data) return true;
      if (!kv) {
        problem = "unavailable";
        emit();
        return false;
      }
      try {
        kv.setItem(STORAGE_KEY, serialize(next));
      } catch {
        problem = "quota";
        emit();
        return false;
      }
      if (problem === "quota") problem = null;
      data = next;
      emit();
      return true;
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    reload() {
      load();
      emit();
    },
  };
}

/** ブラウザの localStorage(使えなければ null) */
export function browserStorage(): KeyValue | null {
  try {
    const ls = window.localStorage;
    return ls ?? null;
  } catch {
    return null;
  }
}
