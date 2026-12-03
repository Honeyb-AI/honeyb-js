import { describe, expect, expectTypeOf, it, vi } from "vitest";

import { Honeyb, HoneybError, OPERATIONS, type Body, type Success } from "../src/index.js";

function fakeFetch(status = 200, body: unknown = { ok: true }, headers: Record<string, string> = {}) {
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...headers },
    }),
  );
}

describe("Honeyb client", () => {
  it("names one method per operation in the OpenAPI document", () => {
    const client = new Honeyb({ apiKey: "hb_live_x", fetch: fakeFetch() });
    expect(OPERATIONS).toHaveLength(18);
    for (const op of OPERATIONS) expect(typeof (client as unknown as Record<string, unknown>)[op.id]).toBe("function");
  });

  it("sends the key as a bearer token, the JSON body and an idempotency key on a create", async () => {
    const fetch = fakeFetch(201, { id: "t1" });
    const client = new Honeyb({ apiKey: "hb_live_x", fetch });
    const body = { brand: { name: "Acme" }, engines: ["chatgpt"], prompts: ["Best billing tool?"] } as Body<"createTask">;

    await client.createTask(body);

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://app.honeyb.ai/api/platform/v1/tasks");
    const headers = init?.headers as Record<string, string>;
    expect(init?.method).toBe("POST");
    expect(headers.Authorization).toBe("Bearer hb_live_x");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(init?.body as string)).toEqual(body);
  });

  it("keeps an idempotency key the caller gives, and sends none on a read", async () => {
    const fetch = fakeFetch();
    const client = new Honeyb({ apiKey: "hb_live_x", fetch });

    await client.createRankCheck({} as Body<"createRankCheck">, { idempotencyKey: "retry-1" });
    await client.getTask("t/1");

    expect((fetch.mock.calls[0][1]?.headers as Record<string, string>)["Idempotency-Key"]).toBe("retry-1");
    expect(fetch.mock.calls[1][0]).toBe("https://app.honeyb.ai/api/platform/v1/tasks/t%2F1");
    expect((fetch.mock.calls[1][1]?.headers as Record<string, string>)["Idempotency-Key"]).toBeUndefined();
  });

  it("puts query parameters in the URL and leaves out unset ones", async () => {
    const fetch = fakeFetch();
    await new Honeyb({ apiKey: "k", fetch }).listTaskResults("t1", { page: 2, pageSize: undefined });

    expect(fetch.mock.calls[0][0]).toBe("https://app.honeyb.ai/api/platform/v1/tasks/t1/results?page=2");
  });

  it("reads the key from HONEYB_API_KEY, and sends no Authorization without one", async () => {
    const fetch = fakeFetch();
    vi.stubEnv("HONEYB_API_KEY", "hb_live_env");
    await new Honeyb({ fetch }).getCatalog();
    vi.stubEnv("HONEYB_API_KEY", "");
    await new Honeyb({ fetch }).getCatalog();
    vi.unstubAllEnvs();

    expect((fetch.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe("Bearer hb_live_env");
    expect((fetch.mock.calls[1][1]?.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("throws HoneybError with the stable code, Retry-After and the error page", async () => {
    const fetch = fakeFetch(429, { error: "rate_limited", message: "Slow down" }, { "retry-after": "7" });
    const error = await new Honeyb({ apiKey: "k", fetch }).listTasks().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HoneybError);
    expect(error).toMatchObject({ status: 429, code: "rate_limited", retryAfter: 7, message: "rate_limited: Slow down" });
    expect((error as HoneybError).docsUrl).toBe("https://app.honeyb.ai/docs/errors/rate_limited");
  });

  it("gives a code even when the error body is not JSON", async () => {
    const fetch = vi.fn(async () => new Response("<html>bad gateway</html>", { status: 502 }));
    const error = (await new Honeyb({ apiKey: "k", fetch }).getCatalog().catch((e: unknown) => e)) as HoneybError;

    expect(error.code).toBe("http_502");
    expect(error.body).toBe("<html>bad gateway</html>");
  });

  it("sends an idempotency key given to call(), so a create retried that way is not charged twice", async () => {
    const fetch = fakeFetch(201);
    await new Honeyb({ apiKey: "k", fetch }).call("POST", "/tasks", { body: {}, idempotencyKey: "retry-1" });
    await new Honeyb({ apiKey: "k", fetch }).call("POST", "/tasks", { body: {} });

    expect((fetch.mock.calls[0][1]?.headers as Record<string, string>)["Idempotency-Key"]).toBe("retry-1");
    expect((fetch.mock.calls[1][1]?.headers as Record<string, string>)["Idempotency-Key"]).toBeUndefined();
  });

  it("links the error index, not a missing page, for an error with no code", () => {
    expect(new HoneybError(502, "<html>").docsUrl).toBe("https://app.honeyb.ai/docs/errors");
  });

  it("calls any path with call()", async () => {
    const fetch = fakeFetch();
    await new Honeyb({ apiKey: "k", fetch, baseUrl: "https://example.test/v1/" }).call("GET", "tasks", { query: { page: 1 } });

    expect(fetch.mock.calls[0][0]).toBe("https://example.test/v1/tasks?page=1");
  });

  it("types responses from the OpenAPI document", () => {
    expectTypeOf<Success<"getTask">>().not.toBeUnknown();
    expectTypeOf<Success<"getTask">>().not.toBeAny();
    expectTypeOf<Success<"getTask">>().toHaveProperty("id");
    expectTypeOf<Body<"createTask">>().toHaveProperty("prompts");
    expectTypeOf<Success<"createRankCheck">>().not.toBeUnknown();
  });
});
