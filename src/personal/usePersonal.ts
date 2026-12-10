// お気に入りと個人メモ(F-11・F-12)を React から読む。保存はブラウザの localStorage だけ(store.ts)。

import { useSyncExternalStore } from "react";
import type { PersonalData } from "./favorites";
import { browserStorage, createPersonalStore, type PersonalStore, STORAGE_KEY, type StoreProblem } from "./store";

let shared: PersonalStore | null = null;

/** ページに1つの保存(別のタブで変わったら読み直す) */
export function personalStore(): PersonalStore {
  if (!shared) {
    const store = createPersonalStore(browserStorage());
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY || e.key === null) store.reload();
    });
    shared = store;
  }
  return shared;
}

export function usePersonal(): { data: PersonalData; problem: StoreProblem; store: PersonalStore } {
  const store = personalStore();
  const data = useSyncExternalStore(store.subscribe, store.get, store.get);
  const problem = useSyncExternalStore(store.subscribe, store.problem, store.problem);
  return { data, problem, store };
}
