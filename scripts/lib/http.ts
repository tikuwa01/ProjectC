// 外部への問い合わせの共通部分。個人の情報は送らない(一般的なツール名だけを名乗る)。

export const USER_AGENT = "projectc-fetch-genes/0.1";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface FetchResult {
  body: string;
  headers: Headers;
}

/** 失敗したら間をあけて最大4回まで試す */
export async function fetchText(url: string, retries = 4): Promise<FetchResult> {
  let lastError: unknown;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
      if (res.status === 429 || res.status >= 500) {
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
      await sleep(1000 * 2 ** attempt);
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
