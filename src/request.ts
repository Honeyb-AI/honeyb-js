export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RequestOptions {
  /**
   * Sent as `Idempotency-Key` on the operations that create something
   * (tasks, rank checks, SERPs). The same key sent again returns the first
   * result instead of a second, charged one. One is made for you when unset.
   */
  idempotencyKey?: string;
  /** Aborts the request. */
  signal?: AbortSignal;
  /** Extra headers. `Authorization` is always the client's key. */
  headers?: Record<string, string>;
}

export interface RequestInit extends RequestOptions {
  body?: unknown;
  query?: object;
  /** The operation accepts `Idempotency-Key`. */
  idempotent?: boolean;
}

export type Requester = <T>(method: HttpMethod, path: string, init?: RequestInit) => Promise<T>;

/** A non-2xx answer from the API. `code` is the stable `error` field. */
export class HoneybError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: unknown;
  /** Seconds from `Retry-After`, on 429 and 503. */
  readonly retryAfter?: number;

  constructor(status: number, body: unknown, retryAfter?: number) {
    const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const code = typeof record.error === "string" ? record.error : `http_${status}`;
    const message = typeof record.message === "string" ? record.message : `Honeyb API answered ${status}`;
    super(`${code}: ${message}`);
    this.name = "HoneybError";
    this.status = status;
    this.code = code;
    this.body = body;
    this.retryAfter = retryAfter;
  }

  /** What the code means and what to do: https://app.honeyb.ai/docs/errors/{code}. */
  get docsUrl(): string {
    return this.code.startsWith("http_")
      ? "https://app.honeyb.ai/docs/errors"
      : `https://app.honeyb.ai/docs/errors/${this.code}`;
  }
}

export function buildQuery(query: object | undefined): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    params.append(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}
