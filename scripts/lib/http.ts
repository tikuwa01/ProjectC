// 外部への問い合わせの共通部分。個人の情報は送らない(一般的なツール名だけを名乗る)。

export const USER_AGENT = "projectc-fetch-genes/0.1";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface FetchResult {
  body: string;
  headers: Headers;
}

/** Retry-After 見出し(秒、または日時)→ 待つミリ秒。読めなければ null。長すぎる値は 120 秒で止める */
export function retryAfterMs(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const sec = Number(value.trim());
  const ms = Number.isFinite(sec) ? sec * 1000 : Date.parse(value) - now;
  if (!Number.isFinite(ms)) return null;
  return Math.min(Math.max(ms, 0), 120_000);
}

/** 失敗したら間をあけて最大4回まで試す。429・5xx は待ってやり直す(Retry-After があれば従う) */
export async function fetchText(url: string, retries = 4): Promise<FetchResult> {
  let lastError: unknown;
  for (let attempt = 0; attempt < retries; attempt++) {
    let wait = 1000 * 2 ** attempt;
    try {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
      if (res.status === 429 || res.status >= 500) {
        wait = Math.max(wait, retryAfterMs(res.headers.get("retry-after")) ?? 0);
        throw new Error(`HTTP ${res.status}`);
      }
      if (!res.ok) {
        const text = await res.text();
        throw new FatalHttpError(`HTTP ${res.status}: ${url}\n${text.slice(0, 500)}`);
      }
      return { body: await res.text(), headers: res.headers };
    } catch (e) {
      if (e instanceof FatalHttpError) throw e;
      lastError = e;
      if (attempt < retries - 1) await sleep(wait);
    }
  }
  throw new Error(`取得に失敗しました: ${url}: ${String(lastError)}`);
}

class FatalHttpError extends Error {}

/** 呼び出しの間隔を一定以上あける */
export class RateLimiter {
  private last = 0;
  constructor(private readonly intervalMs: number) {}
  async wait(): Promise<void> {
    const now = Date.now();
    const delay = this.last + this.intervalMs - now;
    if (delay > 0) await sleep(delay);
    this.last = Date.now();
  }
}
