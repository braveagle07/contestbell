export type SourceHealthState = "ok" | "stale" | "failing";

export interface FetchJsonResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  retryAttempted: boolean;
  errorType?: "timeout" | "network" | "http" | "parse";
}

function isRetryableHttpStatus(status: number): boolean {
  // Never retry 401/403/404; retry transient 408/429/5xx once
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resilient JSON fetch helper with bounded timeout, single retry with backoff on transient failures,
 * explicit handling for 403/404/429/5xx, and zero thrown raw errors.
 */
export async function fetchJsonWithRetry<T>(
  url: string,
  options: {
    headers?: Record<string, string>;
    timeoutMs?: number;
    backoffMs?: number;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<FetchJsonResult<T>> {
  const {
    headers,
    timeoutMs = 10_000,
    backoffMs = 500,
    fetchImpl = fetch,
  } = options;

  let lastStatus = 0;
  let lastErrorType: FetchJsonResult<T>["errorType"] = "network";
  let retryAttempted = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt === 1) {
      retryAttempted = true;
      if (backoffMs > 0) await sleep(backoffMs);
    }

    try {
      const res = await fetchImpl(url, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });

      lastStatus = res.status;
      if (!res.ok) {
        lastErrorType = "http";
        if (attempt === 0 && isRetryableHttpStatus(res.status)) {
          continue;
        }
        return {
          ok: false,
          status: res.status,
          data: null,
          retryAttempted,
          errorType: "http",
        };
      }

      const json = (await res.json()) as T;
      return {
        ok: true,
        status: res.status,
        data: json,
        retryAttempted,
      };
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      const isSyntax = err instanceof SyntaxError;
      lastErrorType = isSyntax ? "parse" : isTimeout ? "timeout" : "network";
      if (attempt === 0 && !isSyntax) {
        continue;
      }
      return {
        ok: false,
        status: lastStatus,
        data: null,
        retryAttempted,
        errorType: lastErrorType,
      };
    }
  }

  return {
    ok: false,
    status: lastStatus,
    data: null,
    retryAttempted,
    errorType: lastErrorType,
  };
}
