import { randomUUID } from "node:crypto";

import { Operations } from "./operations.js";
import { buildQuery, HoneybError, type HttpMethod, type RequestInit } from "./request.js";

export const DEFAULT_BASE_URL = "https://app.honeyb.ai/api/platform/v1";
export const VERSION = "0.1.0";

export interface HoneybOptions {
  /** A platform key (`hb_live_...`). Defaults to the `HONEYB_API_KEY` environment variable. */
  apiKey?: string;
  /** Defaults to `HONEYB_BASE_URL`, then the production API. */
  baseUrl?: string;
  /** A `fetch` to use instead of the global one. */
  fetch?: typeof fetch;
}

const env = (name: string): string | undefined =>
  typeof process === "undefined" ? undefined : process.env[name] || undefined;

/**
 * The Honeyb Platform API. One method per operation, named by its
 * `operationId`; every response and body is typed from the OpenAPI document.
 *
 * ```ts
 * const honeyb = new Honeyb(); // reads HONEYB_API_KEY
 * const task = await honeyb.createTask({ brand: { name: "Acme", url: "https://acme.com" }, engines: ["chatgpt"], prompts: ["Best billing tool?"] });
 * ```
 */
export class Honeyb extends Operations {
  readonly baseUrl: string;
  readonly #apiKey: string | undefined;
  readonly #fetch: typeof fetch;

  constructor(options: HoneybOptions = {}) {
    super();
    this.#apiKey = options.apiKey ?? env("HONEYB_API_KEY");
    this.baseUrl = (options.baseUrl ?? env("HONEYB_BASE_URL") ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.#fetch = options.fetch ?? globalThis.fetch;
    if (!this.#fetch) throw new Error("No fetch available: use Node 18 or later, or pass `fetch`.");
  }

  /** Any operation by method and path, for one this version does not name yet. */
  protected request = async <T>(method: HttpMethod, path: string, init: RequestInit = {}): Promise<T> => {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "User-Agent": `honeyb-js/${VERSION}`,
      ...init.headers,
    };
    if (this.#apiKey) headers.Authorization = `Bearer ${this.#apiKey}`;
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    // A create gets a new key per call unless one is given; a key the caller
    // gives is always sent, so `call()` can retry a create safely too.
    if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
    else if (init.idempotent) headers["Idempotency-Key"] = randomUUID();

    const response = await this.#fetch(`${this.baseUrl}${path}${buildQuery(init.query)}`, {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
    });
    const text = await response.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      // Not JSON: keep the text.
    }
    if (!response.ok) {
      const retryAfter = Number(response.headers.get("retry-after"));
      throw new HoneybError(response.status, body, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined);
    }
    return body as T;
  };

  /** Calls any path under the API base, e.g. a newer operation: `honeyb.call("GET", "/tasks")`. */
  call<T = unknown>(method: HttpMethod, path: string, init?: Omit<RequestInit, "idempotent">): Promise<T> {
    return this.request<T>(method, path.startsWith("/") ? path : `/${path}`, init);
  }
}
